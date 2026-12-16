/**
 * Line儲存櫃：照片／影片畫面上的「日期浮水印」（杜杜龍 2026-12-16）。
 * 例如手機自動加在左下角的「臺中市｜2026年11月14日 15:02」。讀到的日期就是這個檔案的拍攝日期，寫進 locker_items.taken_at，
 * 縮圖日期因此顯示真正的拍攝日（不再是上傳日）。規則見 docs/rules/line-locker.md「浮水印日期」。
 *
 * 為了省 AI 額度：
 * - 影片不讀整支，只用 Cloudflare 影片處理（env.VIDEO）擷取第 1 秒的一張畫面；照片直接用原圖。
 * - 只把畫面「下方 30%」裁下來給 AI 看（浮水印都在下方），問題也只問日期、回答很短。
 * - 照片已經有拍攝日期（EXIF）就不辨識（浮水印日期和拍攝日期是同一天）；影片超過 100MB 或 10 分鐘（影片處理的上限）也跳過。
 * - 讀不到日期就記成 none，不再重試，維持原本的日期順位。
 * 開關與優先順序在「設定 › AI 文字辨識 › 辨識優先順序與開關」（search-settings 的 aiOnStamp／aiPrioStamp），排程 ai-batch.ts 處理。
 */
import type { D1Database, Env } from "./d1.ts";
import { prepareVisionImage } from "./ai-image.ts";
import { askVision } from "./edm-vision.ts";
import { loadSelection } from "./ai-models.ts";

const STALE = () => new Date(Date.now() - 600_000).toISOString();
/** 影片處理的上限（Cloudflare Media Transformations：輸入 100MB、10 分鐘）。 */
export const STAMP_VIDEO_MAX_BYTES = 100 * 1024 * 1024;
export const STAMP_VIDEO_MAX_SEC = 600;
/** 只看畫面下方這個比例。 */
export const STAMP_BOTTOM = 0.3;

export const STAMP_PROMPT =
  '這是一張照片或影片畫面的「下方」。請找畫面上有沒有拍攝日期的文字（例如手機或相機自動加的浮水印「2026年11月14日 15:02」「2026/11/14 15:02」「2026.11.14」）。有就讀出那個日期，沒有就填 null，不可以猜。只回傳 JSON，不要其他說明：{"date":"YYYY-MM-DD 或 null"}';

const pad = (n: number) => String(n).padStart(2, "0");
const real = (y: number, m: number, d: number): string | null => {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const iso = `${y}-${pad(m)}-${pad(d)}`;
  return new Date(iso + "T00:00:00Z").toISOString().slice(0, 10) === iso ? iso : null;
};

/**
 * 從 AI 的回答取出日期：先看 JSON 的 date，再從文字裡找「年月日」或「YYYY/MM/DD」寫法。
 * 日期不可以晚於上傳日的隔天（拍攝一定在上傳之前；容許時區差一天），否則當作讀錯。
 */
export function parseStampDate(raw: string, uploaded?: Date): string | null {
  const cands: string[] = [];
  const j = /\{[\s\S]*?\}/.exec(raw);
  if (j) {
    try {
      const v = (JSON.parse(j[0]) as { date?: unknown }).date;
      if (typeof v === "string") {
        const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v.trim());
        if (m) cands.push(real(+m[1]!, +m[2]!, +m[3]!) ?? "");
      }
    } catch {
      /* 不是 JSON：下面從文字找 */
    }
  }
  for (const m of raw.matchAll(/(\d{4})\s*(?:年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日|[/.\-](\d{1,2})[/.\-](\d{1,2}))/g)) {
    cands.push(real(+m[1]!, +(m[2] ?? m[4])!, +(m[3] ?? m[5])!) ?? "");
  }
  const limit = uploaded ? new Date(uploaded.getTime() + 2 * 86_400_000).toISOString().slice(0, 10) : "9999-12-31";
  return cands.find((d) => d && d <= limit) ?? null;
}

/** 還沒檢查浮水印的儲存櫃照片與影片編號。 */
export async function stampIds(db: D1Database, limit: number): Promise<string[]> {
  const { results } = await db
    .prepare("SELECT id FROM locker_items WHERE kind IN ('image', 'video') AND r2_key IS NOT NULL AND (stamp_status = '' OR (stamp_status = 'working' AND stamp_at < ?)) ORDER BY created_at DESC LIMIT ?")
    .bind(STALE(), limit)
    .all<{ id: string }>();
  return results.map((r) => r.id);
}

/** 只留畫面下方 30%（轉成 JPEG、寬度最多 1200）；裁不了就整張縮小送。 */
async function bottomStrip(env: Env, bytes: Uint8Array, type: string): Promise<{ bytes: Uint8Array; type: string }> {
  if (env.IMAGES?.info) {
    try {
      const info = await env.IMAGES.info(new Blob([bytes as BlobPart]).stream());
      const w = info.width ?? 0;
      const h = info.height ?? 0;
      if (w > 0 && h > 0) {
        const out = await env.IMAGES.input(new Blob([bytes as BlobPart]).stream())
          .transform({ trim: { top: Math.floor(h * (1 - STAMP_BOTTOM)) }, width: Math.min(w, 1200), fit: "scale-down" })
          .output({ format: "image/jpeg", quality: 85 });
        const b = new Uint8Array(await out.response().arrayBuffer());
        if (b.length) return { bytes: b, type: "image/jpeg" };
      }
    } catch {
      /* 裁不了：用整張 */
    }
  }
  return prepareVisionImage(env, bytes, type, 1200);
}

/** 檢查一個儲存櫃檔案的浮水印日期；額度用完（AiStopped）把狀態退回排隊再往外丟。 */
export async function stampLockerItem(env: Env, db: D1Database, id: string): Promise<void> {
  if (!env.AI || !env.MEDIA) return;
  const row = await db.prepare("SELECT kind, r2_key, mime, bytes, duration_sec, taken_at, created_at FROM locker_items WHERE id = ?").bind(id).first<{ kind: string; r2_key: string | null; mime: string; bytes: number; duration_sec: number; taken_at: string | null; created_at: string | null }>();
  if (!row?.r2_key) return;
  const set = (status: string) => db.prepare("UPDATE locker_items SET stamp_status = ?, stamp_at = ? WHERE id = ?").bind(status, new Date().toISOString(), id).run();
  // 不必辨識的直接標記（不花 AI）。
  if (row.kind === "image" && row.taken_at) return void (await set("skip"));
  if (row.kind === "video" && (row.bytes > STAMP_VIDEO_MAX_BYTES || row.duration_sec > STAMP_VIDEO_MAX_SEC)) return void (await set("skip"));
  if (row.kind === "video" && !env.VIDEO) return; // 沒有影片處理綁定：先不動，之後再試
  const claim = await db.prepare("UPDATE locker_items SET stamp_status = 'working', stamp_at = ? WHERE id = ? AND (stamp_status = '' OR (stamp_status = 'working' AND stamp_at < ?))").bind(new Date().toISOString(), id, STALE()).run();
  if (!claim.meta?.changes) return;
  const release = () => db.prepare("UPDATE locker_items SET stamp_status = '' WHERE id = ? AND stamp_status = 'working'").bind(id).run();
  const obj = await env.MEDIA.get(row.r2_key);
  if (!obj) return void (await set("failed"));
  let img: { bytes: Uint8Array; type: string };
  try {
    if (row.kind === "video") {
      // 只擷取一張畫面（第 1 秒；浮水印整支影片都在），不讀整支影片內容。
      const res = await env.VIDEO!.input(obj.body as ReadableStream<Uint8Array>).transform({ width: 1080, fit: "scale-down" }).output({ mode: "frame", time: "1s", format: "jpg" }).response();
      if (!res.ok) return void (await set("failed"));
      img = { bytes: new Uint8Array(await res.arrayBuffer()), type: "image/jpeg" };
    } else {
      img = { bytes: new Uint8Array(await new Response(obj.body).arrayBuffer()), type: obj.httpMetadata?.contentType ?? row.mime ?? "image/jpeg" };
    }
    img = await bottomStrip(env, img.bytes, img.type);
  } catch {
    return void (await set("failed"));
  }
  if (!img.bytes.length || img.bytes.length > 3 * 1024 * 1024) return void (await set("failed"));
  const model = (await loadSelection(db)).edm_vision!;
  let r;
  try {
    r = await askVision(env, db, model, { prompt: STAMP_PROMPT, bytes: img.bytes, type: img.type, maxTokens: 60, inputTokens: 900, outputTokens: 40 });
  } catch (e) {
    await release();
    throw e;
  }
  if (r.status === "retry") return void (await release());
  if (r.status === "failed") return void (await set("failed"));
  const date = parseStampDate(r.text, row.created_at ? new Date(row.created_at) : undefined);
  if (!date) return void (await set("none"));
  // 畫面上的日期文字優先（杜杜龍 2026-12-16）：寫進拍攝日期。
  await db.prepare("UPDATE locker_items SET taken_at = ?, stamp_status = 'done', stamp_at = ? WHERE id = ?").bind(date, new Date().toISOString(), id).run();
}
