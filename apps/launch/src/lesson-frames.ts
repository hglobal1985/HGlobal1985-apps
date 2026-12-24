import type { Env } from "./d1.ts";
import { muxThumbnail } from "./mux.ts";
import { shrinkImage } from "./image-store.ts";
import { FRAME_RETRY_HOURS } from "./contract/media-misc.ts";
import { dropImage } from "./core/image-store.ts";
import { gjSql } from "./contract/ganjing.ts";
import { pausedNow } from "./core/guard.ts";

/**
 * 影片固定縮圖（封面）：伺服器擷取影片某一秒的畫面存起來，課程頁、清單、播放器載入前都共用這一張。
 * 抓哪一格（杜杜龍 2026-12-10 定的三個順位，設定頁「影片封面規則」可以檢視；contract 的 autoFrameSecond）：
 *   1. 你在編輯教材指定的那一格（剪輯時間軸「使用當前封面」＝縮圖秒數 thumb_second），最優先、最先抓；
 *   1.5 AI 挑的那一格（ai_second，2026-12-21 AI 挑封面，core/cover-pick.ts 挑好會直接存好封面圖）；
 *   2. 沒有指定：系統自動抓「開始時間＋20 秒」（沒有開始時間＝第 20 秒；剪輯區間不到 20 秒＝區間正中間；影片本身更短＝影片正中間，yt-frame.ts）；
 *   3. 抓不到（還在排隊、或失敗）：用影片連結自己的預設縮圖（YouTube 的縮圖；Mux 由伺服器即時給同一秒的縮圖）。
 *   手動上傳的封面圖不在這三個順位裡：有上傳就一律顯示上傳的（course-admin.ts 的 coverUrl）。
 * - 對象：YouTube、Mux 影片（章節、教材；不含區塊、完整版也算）。
 * - YouTube 用伺服器端瀏覽器（yt-frame.ts）、Mux 用簽名縮圖 API；壓縮後存進 R2（lesson/frame/<教材>-<時間>.jpg），記在 lessons.frame_key。
 * - frame_src 記住這張圖是「哪支影片哪一秒」：換了影片、時間或縮圖秒數就自動重新擷取、舊圖刪除。
 * - 什麼時候跑：存檔改了影片或時間時馬上在背景跑那一堂（ctx.defer），另外排程補其他的（contract 的 FRAME_CRON：每 10 分鐘、每次最多 20 張、最多花 6 分鐘）。
 * - 順序：你指定的那一格先抓，再來是還沒抓過的，失敗待重試的排最後。
 * - 失敗（杜杜龍 2026-12-10 同意的改善）：排程裡 YouTube 失敗一次（含馬上重試）就不再抓這一輪剩下的 YouTube（被 YouTube 擋的時候整批都會失敗，繼續抓只是浪費時間），
 *   留到下一輪；同一個來源失敗後依次隔 1 小時、6 小時、1 天、之後每 7 天再試（frame_src＝「!來源#時間#次數」）。
 */
// 自動抓圖的秒數（第二順位），和 contract 的 autoFrameSecond 一致。
const AUTO_SEC = "(CASE WHEN end_seconds IS NOT NULL AND end_seconds > COALESCE(start_seconds, 0) AND COALESCE(start_seconds, 0) + 20 >= end_seconds THEN (COALESCE(start_seconds, 0) + end_seconds) / 2 ELSE COALESCE(start_seconds, 0) + 20 END)";
// AI 挑的那一格（ai_second，杜杜龍 2026-12-21，core/cover-pick.ts）排在「你指定的那一格」之後、「開始時間＋20 秒」之前；剪輯時間改了、不在區間內就不用。
const AI_SEC = "(CASE WHEN ai_second IS NOT NULL AND ai_second >= COALESCE(start_seconds, 0) AND (end_seconds IS NULL OR ai_second <= end_seconds) THEN ai_second END)";
export const FRAME_SEC = `COALESCE(thumb_second, ${AI_SEC}, ${AUTO_SEC})`;
/** 這一堂要哪一張固定縮圖（「來源:影片@秒數」）；NULL＝不需要（不是影片，或是乾淨世界的影片：用它自己的封面圖）。 */
export const FRAME_WANT = `CASE WHEN media_type IN ('youtube','mux') AND media_ref IS NOT NULL AND media_ref <> '' AND NOT ${gjSql("")} AND kind <> 'section' THEN media_type || ':' || media_ref || '@' || CAST(${FRAME_SEC} AS TEXT) END`;
const WANT = FRAME_WANT;
/** 失敗後多久再試：第 1 次 1 小時、第 2 次 6 小時、第 3 次 1 天、之後每 7 天（YouTube 偶爾一次讀不到；已下架、不允許嵌入的影片不要一直試）。 */
export const RETRY_AFTER_MS = FRAME_RETRY_HOURS.map((h) => h * 3600_000);
/** 解析失敗紀錄「!來源#時間#次數」（舊格式沒有次數＝1）。 */
export function parseFail(src: string | null): { want: string; at: number; n: number } | null {
  if (!src?.startsWith("!")) return null;
  const [want, at, n] = src.slice(1).split("#");
  return { want: want ?? "", at: Number(at) || 0, n: Math.max(1, Number(n) || 1) };
}

type Row = { id: string; media_type: string; media_ref: string; sec: number; want: string; frame_src: string | null; frame_key: string | null };

type Capture = (r: { media_type: string; media_ref: string; sec: number }, shared: { browser?: { close(): Promise<void> } }) => Promise<{ bytes: Uint8Array<ArrayBuffer>; type: string }>;

/** 真正擷取畫面：Mux 用簽名縮圖 API（秒數簽進 JWT），YouTube 用伺服器端瀏覽器。測試可以換成假的（opts.capture）。 */
const realCapture = (env: Env): Capture => async (r, shared) => {
  if (r.media_type === "mux") {
    const f = await muxThumbnail(env, r.media_ref, r.sec, 960);
    if (!f) throw Error("Mux 截圖失敗");
    return f;
  }
  const { youtubeFrame } = await import("./yt-frame.ts");
  return { bytes: await youtubeFrame(env, r.media_ref, r.sec, shared as never, { wide: true }), type: "image/jpeg" };
};

/** retry：失敗馬上再試一次（排程用；存檔後的背景工作只有 30 秒，不重試，交給排程）。 */
/** budgetMs：最多花多久（超過就不再開始下一張，留給排程後面的工作；剩下的下一輪再抓）。 */
/** stopOnFail：YouTube 失敗一次就不再抓這一輪剩下的 YouTube（排程用；Mux 照常）。 */
export async function refreshFrames(env: Env, opts: { ids?: string[]; limit?: number; capture?: Capture; retry?: boolean; budgetMs?: number; stopOnFail?: boolean } = {}): Promise<number> {
  const deadline = opts.budgetMs === undefined ? Infinity : Date.now() + opts.budgetMs;
  const capture = opts.capture ?? realCapture(env);
  const db = env.DB;
  const bucket = env.MEDIA;
  if (!bucket) return 0;
  const only = opts.ids?.length ? ` AND id IN (${opts.ids.map(() => "?").join(",")})` : "";
  const ids = opts.ids ?? [];
  // 時間拿掉、換成不是影片：清掉固定縮圖（回到預設縮圖）。
  const stale = await db.prepare(`SELECT id, frame_key FROM lessons WHERE frame_src IS NOT NULL AND (${WANT}) IS NULL${only}`).bind(...ids).all<{ id: string; frame_key: string | null }>();
  for (const r of stale.results) {
    await db.prepare("UPDATE lessons SET frame_key = NULL, frame_src = NULL WHERE id = ?").bind(r.id).run();
    if (r.frame_key) await dropImage(env, r.frame_key);
  }
  const rows = await db
    .prepare(`SELECT id, media_type, media_ref, ${FRAME_SEC} AS sec, (${WANT}) AS want, frame_src, frame_key FROM lessons WHERE (${WANT}) IS NOT NULL AND (frame_src IS NULL OR frame_src <> (${WANT}))${only} ORDER BY COALESCE(frame_src LIKE '!%', 0), (thumb_second IS NULL), id LIMIT 2000`)
    .bind(...ids)
    .all<Row>();
  const now = Date.now();
  const todo = rows.results.filter((r) => {
    const f = parseFail(r.frame_src);
    if (!f || f.want !== r.want) return true;
    return now - f.at > RETRY_AFTER_MS[Math.min(f.n, RETRY_AFTER_MS.length) - 1]!; // 同一個來源失敗過：照失敗次數拉長間隔再試
  });
  const limit = opts.limit ?? 4;
  let done = 0;
  let tried = 0;
  let ytStopped = false;
  const shared: { browser?: { close(): Promise<void> } } = {};
  try {
    for (const r of todo) {
      if (tried >= limit || Date.now() >= deadline || (await pausedNow())) break;
      if (ytStopped && r.media_type === "youtube") continue; // 這一輪 YouTube 已經失敗過：剩下的 YouTube 留到下一輪
      tried++;
      try {
        const { bytes, type } = await capture(r, shared).catch((e: unknown) => (opts.retry ? capture(r, shared) : Promise.reject(e)));
        const shrunk = await shrinkImage(env, bytes.buffer, type, "general");
        const key = `lesson/frame/${r.id}-${now.toString(36)}.${shrunk.type === "image/png" ? "png" : shrunk.type === "image/webp" ? "webp" : shrunk.type === "image/avif" ? "avif" : "jpg"}`;
        await bucket.put(key, shrunk.data, { httpMetadata: { contentType: shrunk.type } });
        // 擷取期間影片或時間又被改了，或別的工作已經存好同一張：這張作廢（時間改了就下一輪用新的時間重抓）。
        const res = await db.prepare(`UPDATE lessons SET frame_key = ?, frame_src = ? WHERE id = ? AND (${WANT}) = ? AND (frame_src IS NULL OR frame_src <> ?)`).bind(key, r.want, r.id, r.want, r.want).run();
        if (!res.meta?.changes) await bucket.delete(key).catch(() => undefined);
        else if (r.frame_key) await dropImage(env, r.frame_key);
        done++;
      } catch (e) {
        console.error("lesson frame", r.id, e instanceof Error ? e.message : "error");
        const f = parseFail(r.frame_src);
        await db.prepare("UPDATE lessons SET frame_src = ? WHERE id = ?").bind(`!${r.want}#${now}#${f && f.want === r.want ? f.n + 1 : 1}`, r.id).run();
        if (opts.stopOnFail && r.media_type === "youtube") ytStopped = true;
      }
    }
  } finally {
    await shared.browser?.close().catch(() => undefined);
  }
  return done;
}
