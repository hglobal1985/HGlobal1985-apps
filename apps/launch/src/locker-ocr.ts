/**
 * Line儲存櫃：LINE 傳來的活動海報自動辨識（杜杜龍 2026-12-12，規則見 docs/rules/line-locker.md「海報辨識」）。
 * 和中心 EDM 共用同一個視覺模型與讀圖程式（edm-vision.ts 的 readPoster）；結果存在 locker_items 的 ocr_text／event_date。
 * 只辨識「從 LINE 傳來的照片」；讀得出活動日期才當成海報（event_date 有值），其餘只留文字給搜尋用。
 * 開關與優先順序在「設定 › AI 文字辨識 › 辨識優先順序與開關」（search-settings 的 aiOnLocker／aiPrioLocker），排程 ai-batch.ts 每 10 分鐘處理。
 */
import type { D1Database, Env } from "./d1.ts";
import { readPoster, type PosterRead } from "./edm-vision.ts";

const STALE = () => new Date(Date.now() - 600_000).toISOString();
/** 文字太少不算海報（例如只拍到一個日期的收據、截圖）。 */
export const LOCKER_POSTER_MIN_TEXT = 12;

/** 還沒辨識的儲存櫃照片編號（只有 LINE 傳來的）。 */
export async function lockerOcrIds(db: D1Database, limit: number): Promise<string[]> {
  const { results } = await db.prepare("SELECT id FROM locker_items WHERE source IN ('line', 'wechat') AND kind = 'image' AND r2_key IS NOT NULL AND (ocr_status = '' OR (ocr_status = 'working' AND ocr_at < ?)) ORDER BY created_at DESC LIMIT ?").bind(STALE(), limit).all<{ id: string }>();
  return results.map((r) => r.id);
}

/** 辨識一張儲存櫃照片；額度用完（AiStopped）把狀態退回排隊再往外丟。 */
export async function ocrLockerImage(env: Env, db: D1Database, id: string): Promise<void> {
  if (!env.AI || !env.MEDIA) return;
  const claim = await db.prepare("UPDATE locker_items SET ocr_status = 'working', ocr_at = ? WHERE id = ? AND kind = 'image' AND (ocr_status = '' OR (ocr_status = 'working' AND ocr_at < ?))").bind(new Date().toISOString(), id, STALE()).run();
  if (!claim.meta?.changes) return;
  const row = await db.prepare("SELECT r2_key, created_at FROM locker_items WHERE id = ?").bind(id).first<{ r2_key: string | null; created_at: string | null }>();
  if (!row?.r2_key) return;
  const release = () => db.prepare("UPDATE locker_items SET ocr_status = '' WHERE id = ? AND ocr_status = 'working'").bind(id).run();
  let r: PosterRead;
  try {
    r = await readPoster(env, db, row.r2_key, row.created_at ? new Date(row.created_at) : undefined);
  } catch (e) {
    await release();
    throw e;
  }
  if (r.status === "retry") return void (await release());
  if (r.status === "failed") return void (await db.prepare("UPDATE locker_items SET ocr_status = 'failed' WHERE id = ?").bind(id).run());
  const poster = r.date && r.text.length >= LOCKER_POSTER_MIN_TEXT;
  await db.prepare("UPDATE locker_items SET ocr_text = ?, event_date = ?, ocr_status = 'done' WHERE id = ?").bind(r.text, poster ? r.date : null, id).run();
}
