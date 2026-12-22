/**
 * 短影音分享的預覽圖（杜杜龍 2026-12-22：LINE 預覽卡要用這則短影音播放範圍裡的畫面，不要用整支影片的預設縮圖；規則見 docs/rules/reels-home.md）。
 * - 打開分享面板時（GET /reels/share-path 帶 at、sec）就在背景擷取：sec＝按分享當下正在播的那一秒；沒帶就用這一段的正中間。
 * - 同一堂、同一個開始秒數只擷取一次（reel_frames），之後大家共用。影片換掉（src 不同）才重抓。
 * - LINE 來拿圖時（GET /reels/frame）還在擷取就等一下（最多 WAIT_MS）；等不到或失敗＝轉到教材原本的封面，不會沒有圖。
 * - YouTube 靠伺服器端瀏覽器（yt-frame.ts，每次約 5～10 秒，每月 10 小時內不另收費），所以一天最多 DAY_MAX 張，避免有人亂改網址秒數把額度用光。
 */
import type { D1Database, Env } from "../d1.ts";
import { muxThumbnail } from "../mux.ts";

const WAIT_MS = 12_000;
const DAY_MAX = 300;
/** 失敗後多久可以再試；正在擷取超過這個時間視為中斷。 */
const FAIL_MS = 3600_000;
const WORK_MS = 45_000;

export type ReelFrameCapture = (env: Env, l: { media: string; ref: string }, sec: number) => Promise<{ bytes: Uint8Array<ArrayBuffer>; type: string }>;
const realCapture: ReelFrameCapture = async (env, l, sec) => {
  if (l.media === "mux") {
    const f = await muxThumbnail(env, l.ref, sec, 1200);
    if (!f) throw Error("Mux 截圖失敗");
    return f;
  }
  const { youtubeFrame } = await import("../yt-frame.ts");
  return { bytes: await youtubeFrame(env, l.ref, sec, undefined, { wide: true }), type: "image/jpeg" };
};

type Row = { sec: number; src: string; state: string; image_key: string | null; at: number };
const rowOf = (db: D1Database, id: string, start: number) => db.prepare("SELECT sec, src, state, image_key, at FROM reel_frames WHERE lesson_id = ? AND start = ?").bind(id, start).first<Row>();

/** 這一堂能不能用這個開始秒數（只認短影音範圍內的教材、秒數要在教材的區間內）。 */
async function lessonOf(db: D1Database, id: string, start: number): Promise<{ media: string; ref: string } | null> {
  if (!Number.isInteger(start) || start < 0 || start > 86_400) return null;
  const l = await db
    .prepare("SELECT l.media_type AS media, l.media_ref AS ref, l.start_seconds AS lo, l.end_seconds AS hi, COALESCE(l.duration_minutes, 0) AS m FROM lessons l JOIN courses c ON c.id = l.course_id WHERE l.id = ? AND c.status = 'published' AND c.view_scope NOT LIKE 'link_%' AND l.media_type IN ('youtube', 'mux')")
    .bind(id)
    .first<{ media: string; ref: string | null; lo: number | null; hi: number | null; m: number }>();
  if (!l?.ref) return null;
  const lo = l.lo ?? 0;
  const hi = l.hi ?? (l.m > 0 ? lo + (l.m + 1) * 60 : null);
  return start < lo || (hi != null && start > hi) ? null : { media: l.media, ref: l.ref };
}

/** 確保這一段有預覽圖（沒有就擷取）；回傳圖檔位置，沒有就 null。同時好幾個人要同一張時只會擷取一次。 */
export async function ensureReelFrame(env: Env, id: string, start: number, sec: number | null, clipSec: number, capture: ReelFrameCapture = realCapture): Promise<string | null> {
  const db = env.DB;
  const bucket = env.MEDIA;
  const l = bucket ? await lessonOf(db, id, start) : null;
  if (!l || !bucket) return null;
  const src = `${l.media}:${l.ref}`;
  const old = await rowOf(db, id, start);
  const now = Date.now();
  if (old && old.src === src) {
    if (old.state === "ok" && old.image_key) return old.image_key;
    if (now - old.at < (old.state === "fail" ? FAIL_MS : WORK_MS)) return null;
  }
  if (l.media === "youtube") {
    const n = await db.prepare("SELECT COUNT(*) AS n FROM reel_frames WHERE at > ? AND src LIKE 'youtube:%'").bind(now - 86_400_000).first<{ n: number }>();
    if ((n?.n ?? 0) >= DAY_MAX) return null;
  }
  const at = sec != null && Number.isFinite(sec) && sec >= start && sec <= start + clipSec + 1 ? sec : start + clipSec / 2;
  // 搶到的人才擷取：剛剛讀到的那一筆沒有被別人改過才算搶到。
  const got = old
    ? await db.prepare("UPDATE reel_frames SET sec = ?, src = ?, state = 'work', at = ? WHERE lesson_id = ? AND start = ? AND at = ? AND state = ?").bind(at, src, now, id, start, old.at, old.state).run()
    : await db.prepare("INSERT OR IGNORE INTO reel_frames (lesson_id, start, sec, src, state, at) VALUES (?, ?, ?, ?, 'work', ?)").bind(id, start, at, src, now).run();
  if (!got.meta?.changes) return null;
  try {
    const f = await capture(env, l, at);
    const key = `reel/frame/${id}-${start}-${now.toString(36)}.jpg`;
    await bucket.put(key, f.bytes.buffer, { httpMetadata: { contentType: f.type } });
    await db.prepare("UPDATE reel_frames SET state = 'ok', image_key = ? WHERE lesson_id = ? AND start = ?").bind(key, id, start).run();
    return key;
  } catch (e) {
    console.error("reel frame", id, start, e instanceof Error ? e.message : "error");
    await db.prepare("UPDATE reel_frames SET state = 'fail', at = ? WHERE lesson_id = ? AND start = ?").bind(Date.now(), id, start).run();
    return null;
  }
}

/** 等這一段的預覽圖（LINE 來拿圖時用）：有就立刻給，正在擷取就等，還沒有人擷取就現在擷取。 */
export async function waitReelFrame(env: Env, id: string, start: number, clipSec: number, defer?: (p: Promise<unknown>) => void, waitMs = WAIT_MS, capture?: ReelFrameCapture): Promise<string | null> {
  const end = Date.now() + waitMs;
  const job = ensureReelFrame(env, id, start, null, clipSec, capture);
  defer?.(job.catch(() => undefined));
  let key: string | null | undefined = await Promise.race([job, new Promise<undefined>((r) => setTimeout(() => r(undefined), waitMs))]);
  while (!key && Date.now() < end) {
    const r = await rowOf(env.DB, id, start);
    if (r?.state === "ok") key = r.image_key;
    if (key || r?.state !== "work") break;
    await new Promise((ok) => setTimeout(ok, 500));
  }
  return key ?? null;
}
