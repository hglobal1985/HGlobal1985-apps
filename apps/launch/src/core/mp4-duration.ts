/**
 * 從 MP4／MOV／M4A 檔案讀出長度（秒），只讀檔頭的一小段，不必下載整個檔案（杜杜龍 2026-12-16：儲存櫃舊影片沒有記長度，縮圖要顯示時間）。
 * 做法：一格一格跳過最外層的區塊找到 moov，再在 moov 裡找 mvhd（裡面記著「時間刻度」和「總長度」）。
 */
import type { Env } from "../d1.ts";

type Read = (offset: number, length: number) => Promise<Uint8Array>;
const u32 = (b: Uint8Array, i: number) => ((b[i]! << 24) | (b[i + 1]! << 16) | (b[i + 2]! << 8) | b[i + 3]!) >>> 0;
const tag = (b: Uint8Array, i: number) => String.fromCharCode(b[i]!, b[i + 1]!, b[i + 2]!, b[i + 3]!);
const MOOV_MAX = 4 * 1024 * 1024;

/** 讀不出來（不是這類檔案、檔案壞掉）回 0。 */
export async function mp4Duration(read: Read, size: number): Promise<number> {
  let pos = 0;
  for (let hop = 0; hop < 64 && pos + 8 <= size; hop++) {
    const h = await read(pos, 16);
    if (h.length < 8) return 0;
    let len = u32(h, 0);
    const type = tag(h, 4);
    let head = 8;
    if (len === 1) {
      if (h.length < 16) return 0;
      len = u32(h, 8) * 2 ** 32 + u32(h, 12);
      head = 16;
    } else if (len === 0) len = size - pos;
    if (len < head) return 0;
    if (type === "moov") {
      const body = await read(pos + head, Math.min(len - head, MOOV_MAX));
      for (let p = 0; p + 8 <= body.length; ) {
        const l = u32(body, p);
        if (tag(body, p + 4) === "mvhd") {
          const v = body[p + 8]!;
          const [scale, dur] = v === 1 ? [u32(body, p + 28), u32(body, p + 32) * 2 ** 32 + u32(body, p + 36)] : [u32(body, p + 20), u32(body, p + 24)];
          const sec = scale > 0 ? dur / scale : 0;
          return sec > 0 && sec < 48 * 3600 ? Math.max(1, Math.round(sec)) : 0;
        }
        if (l < 8) return 0;
        p += l;
      }
      return 0;
    }
    pos += len;
  }
  return 0;
}

const CURSOR_KEY = "locker_duration_cursor";

/**
 * 排程：替沒有記長度的儲存櫃影片、音檔補上長度（每輪最多 limit 個，從新到舊；用游標記住做到哪裡，讀不出來的不會一直重試）。全部補完就沒有工作。
 */
export async function backfillLockerDurations(env: Env, limit = 20): Promise<number> {
  const bucket = env.MEDIA;
  if (!bucket) return 0;
  const db = env.DB;
  const cur = (await db.prepare("SELECT value FROM ui_settings WHERE key = ?").bind(CURSOR_KEY).first<{ value: string }>().catch(() => null))?.value ?? "9999";
  const { results } = await db
    .prepare("SELECT id, r2_key, bytes, created_at FROM locker_items WHERE duration_sec = 0 AND r2_key IS NOT NULL AND (kind = 'video' OR (kind = 'file' AND mime LIKE 'audio/%')) AND created_at < ? ORDER BY created_at DESC LIMIT ?")
    .bind(cur, limit)
    .all<{ id: string; r2_key: string; bytes: number; created_at: string }>();
  let done = 0;
  for (const r of results) {
    try {
      const read: Read = async (offset, length) => {
        const o = await bucket.get(r.r2_key, { range: { offset, length } });
        return o ? new Uint8Array(await new Response(o.body).arrayBuffer()) : new Uint8Array();
      };
      const sec = await mp4Duration(read, r.bytes);
      if (sec > 0) {
        await db.prepare("UPDATE locker_items SET duration_sec = ? WHERE id = ? AND duration_sec = 0").bind(sec, r.id).run();
        done++;
      }
    } catch (e) {
      console.log("locker_duration_failed", r.id, e instanceof Error ? e.message : String(e));
    }
  }
  const last = results[results.length - 1];
  if (last) await db.prepare("INSERT INTO ui_settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?2").bind(CURSOR_KEY, last.created_at).run();
  return done;
}
