import type { Env } from "./d1.ts";
import { muxThumbnail } from "./mux.ts";
import { shrinkImage } from "./image-store.ts";

/**
 * 影片固定縮圖（杜杜龍 2026-12-10「切換縮圖模式，影片有指定開始時間，縮圖就用開始位置的畫面，而且要存起來當永久固定縮圖，其他地方共用」）：
 * - 對象：YouTube、Mux 影片（章節、教材；不含區塊、完整版也算），有「縮圖秒數」（剪輯時間軸「使用當前封面」）或「開始時間」大於 0 的。
 * - 擷取哪一秒：縮圖秒數優先，沒有就用開始時間。沒有指定時間的影片維持原本的預設縮圖（YouTube 自己的縮圖；Mux 第 20 秒）。
 * - YouTube 用伺服器端瀏覽器（yt-frame.ts）、Mux 用簽名縮圖 API；壓縮後存進 R2（lesson/frame/<教材>-<時間>.jpg），記在 lessons.frame_key。
 * - frame_src 記住這張圖是「哪支影片哪一秒」：換了影片或時間就自動重新擷取、舊圖刪除；時間拿掉就清掉、回到預設縮圖。
 * - 什麼時候跑：存檔改了影片或時間時馬上在背景跑那一堂（ctx.defer），另外每 10 分鐘的排程補其他的（每次最多 20 張、最多花 6 分鐘、失敗馬上再試一次；正式站 YouTube 一張約 15 秒）。
 * - 順序：還沒抓過的先抓，失敗待重試的排最後（杜杜龍 2026-12-10 回報「縮圖仍是舊的」：原本每次只抓 6 張，排在後面的課程要等很久）。
 */
const WANT = "CASE WHEN media_type IN ('youtube','mux') AND media_ref IS NOT NULL AND media_ref <> '' AND kind IN ('chapter','material') AND (thumb_second IS NOT NULL OR start_seconds > 0) THEN media_type || ':' || media_ref || '@' || CAST(COALESCE(thumb_second, start_seconds) AS TEXT) END";
const RETRY_MS = 3600 * 1000; // 失敗的來源 1 小時後再試（YouTube 偶爾一次讀不到，2026-12-10 實測約 1/10）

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
  return { bytes: await youtubeFrame(env, r.media_ref, r.sec, shared as never), type: "image/jpeg" };
};

/** retry：失敗馬上再試一次（排程用；存檔後的背景工作只有 30 秒，不重試，交給排程）。 */
/** budgetMs：最多花多久（超過就不再開始下一張，留給排程後面的工作；剩下的下一輪再抓）。 */
export async function refreshFrames(env: Env, opts: { ids?: string[]; limit?: number; capture?: Capture; retry?: boolean; budgetMs?: number } = {}): Promise<number> {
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
    if (r.frame_key) await bucket.delete(r.frame_key).catch(() => undefined);
  }
  const rows = await db
    .prepare(`SELECT id, media_type, media_ref, COALESCE(thumb_second, start_seconds) AS sec, (${WANT}) AS want, frame_src, frame_key FROM lessons WHERE (${WANT}) IS NOT NULL AND (frame_src IS NULL OR frame_src <> (${WANT}))${only} ORDER BY (frame_src LIKE '!%') LIMIT 60`)
    .bind(...ids)
    .all<Row>();
  const now = Date.now();
  const todo = rows.results.filter((r) => {
    if (!r.frame_src?.startsWith("!")) return true;
    const [src, at] = r.frame_src.slice(1).split("#");
    return src !== r.want || now - Number(at) > RETRY_MS; // 同一個來源剛失敗過：1 小時內不重試
  });
  const limit = opts.limit ?? 4;
  let done = 0;
  const shared: { browser?: { close(): Promise<void> } } = {};
  try {
    for (const r of todo.slice(0, limit)) {
      if (Date.now() >= deadline) break;
      try {
        const { bytes, type } = await capture(r, shared).catch((e: unknown) => (opts.retry ? capture(r, shared) : Promise.reject(e)));
        const shrunk = await shrinkImage(env, bytes.buffer, type, "general");
        const key = `lesson/frame/${r.id}-${now.toString(36)}.${shrunk.type === "image/png" ? "png" : shrunk.type === "image/webp" ? "webp" : shrunk.type === "image/avif" ? "avif" : "jpg"}`;
        await bucket.put(key, shrunk.data, { httpMetadata: { contentType: shrunk.type } });
        // 擷取期間影片或時間又被改了，或別的工作已經存好同一張：這張作廢（時間改了就下一輪用新的時間重抓）。
        const res = await db.prepare(`UPDATE lessons SET frame_key = ?, frame_src = ? WHERE id = ? AND (${WANT}) = ? AND (frame_src IS NULL OR frame_src <> ?)`).bind(key, r.want, r.id, r.want, r.want).run();
        if (!res.meta?.changes) await bucket.delete(key).catch(() => undefined);
        else if (r.frame_key) await bucket.delete(r.frame_key).catch(() => undefined);
        done++;
      } catch (e) {
        console.error("lesson frame", r.id, e instanceof Error ? e.message : "error");
        await db.prepare("UPDATE lessons SET frame_src = ? WHERE id = ?").bind(`!${r.want}#${now}`, r.id).run();
      }
    }
  } finally {
    await shared.browser?.close().catch(() => undefined);
  }
  return done;
}
