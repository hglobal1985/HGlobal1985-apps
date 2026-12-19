/**
 * 檔案總管第二階段之一（杜杜龍 2026-12-19 第五批；規則見 docs/rules/file-manager.md「六之四」）：
 * 操作紀錄（file_log）、觀看與下載統計（locker_items.views、file_meta.downloads、file_stat_days）、素材到期日（file_meta.expire_on）。
 * 這個檔案不 import core/files.ts（files.ts 與 file-folders.ts 都要用到這裡）。
 */
import { FM_OWNER, type FileExpiring, type FileLogAction, type FileLogRow, type FileStats } from "../contract/files.ts";
import type { D1Database, D1PreparedStatement } from "../d1.ts";

/** 台灣今天的日期（YYYY-MM-DD）。到期日、每日統計都用台灣日期。 */
export const todayTw = (now = Date.now()): string => new Date(now + 8 * 3600_000).toISOString().slice(0, 10);
const dayShift = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
/** 到期日的寫法：YYYY-MM-DD（真的有這一天）；空字串＝不會到期。寫錯回 null。 */
export function cleanExpireOn(v: unknown): string | null {
  if (v === "" || v === null) return "";
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const t = Date.parse(`${v}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === v ? v : null;
}
/** 已經過期了嗎（到期日當天還看得到，隔天起看不到）。 */
export const isExpired = (expireOn: string | null | undefined, today = todayTw()): boolean => !!expireOn && expireOn < today;
/** SQL 條件：還沒過期（m＝file_meta 的別名）。 */
export const LIVE_SQL = "(m.expire_on = '' OR m.expire_on >= ?)";

// ---------- 操作紀錄 ----------

export type LogBy = { sub: string; name: string } | null | undefined;
export type LogEntry = { itemId: string; name: string; action: FileLogAction; detail?: string };
/** 寫操作紀錄用的 SQL（讓呼叫端可以和主要的修改放在同一批）。 */
export const logStmt = (db: D1Database, by: LogBy, e: LogEntry): D1PreparedStatement =>
  db.prepare("INSERT INTO file_log (item_id, name, action, detail, by_sub, by_name) VALUES (?, ?, ?, ?, ?, ?)").bind(e.itemId, e.name.slice(0, 200), e.action, (e.detail ?? "").slice(0, 300), by?.sub ?? null, (by?.name ?? "").slice(0, 50));
/** 寫操作紀錄。**寫不進去也不可以讓原本的操作失敗**（紀錄是附帶的）。 */
export async function logFiles(db: D1Database, by: LogBy, entries: LogEntry[]): Promise<void> {
  try {
    for (let i = 0; i < entries.length; i += 50) await db.batch(entries.slice(i, i + 50).map((e) => logStmt(db, by, e)));
  } catch (e) {
    console.log("file_log_failed", e instanceof Error ? e.message : String(e));
  }
}
export const FILE_LOG_PAGE = 50;
/** 讀操作紀錄（新到舊）。itemId 有給＝只看這個檔案；before＝上一頁最後一筆的編號。 */
export async function fileLogs(db: D1Database, o: { itemId?: string; before?: number; limit?: number }): Promise<{ rows: FileLogRow[]; next: number | null }> {
  const limit = Math.max(1, Math.min(100, o.limit ?? FILE_LOG_PAGE));
  const where: string[] = [];
  const args: unknown[] = [];
  if (o.itemId) (where.push("item_id = ?"), args.push(o.itemId));
  if (o.before && o.before > 0) (where.push("id < ?"), args.push(o.before));
  const { results } = await db.prepare(`SELECT id, item_id, name, action, detail, by_name, at FROM file_log ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY id DESC LIMIT ${limit + 1}`).bind(...args).all<{ id: number; item_id: string; name: string; action: FileLogAction; detail: string; by_name: string; at: string }>();
  const page = results.slice(0, limit);
  return { rows: page.map((r) => ({ id: r.id, itemId: r.item_id, name: r.name, action: r.action, detail: r.detail, byName: r.by_name, at: r.at })), next: results.length > limit ? page[page.length - 1]!.id : null };
}

// ---------- 觀看與下載統計 ----------

/** 檔案頁被打開一次（總數在 locker_items.views，routes/locker.ts 原本就會加；這裡記每天的）。 */
export const bumpViewDay = (db: D1Database, itemId: string): Promise<unknown> =>
  db.prepare("INSERT INTO file_stat_days (item_id, day, views) VALUES (?, ?, 1) ON CONFLICT(item_id, day) DO UPDATE SET views = views + 1").bind(itemId, todayTw()).run().catch(() => undefined);
/** 被下載一次（用檔案位置找回是哪個檔案；同一份內容掛在好幾個項目時，每個都算）。只算檔案總管的檔案。 */
export async function bumpDownload(db: D1Database, r2Key: string): Promise<void> {
  try {
    const { results } = await db.prepare("SELECT id FROM locker_items WHERE owner_sub = ? AND r2_key = ? LIMIT 5").bind(FM_OWNER, r2Key).all<{ id: string }>();
    if (!results.length) return;
    const day = todayTw();
    await db.batch(results.flatMap((r) => [db.prepare("UPDATE file_meta SET downloads = downloads + 1 WHERE item_id = ?").bind(r.id), db.prepare("INSERT INTO file_stat_days (item_id, day, downloads) VALUES (?, ?, 1) ON CONFLICT(item_id, day) DO UPDATE SET downloads = downloads + 1").bind(r.id, day)]));
  } catch {
    // 統計寫不進去不影響下載
  }
}
/** 一個檔案的統計：總數與近 30 天。 */
export async function fileStats(db: D1Database, itemId: string): Promise<FileStats> {
  const [m, d] = await Promise.all([
    db.prepare("SELECT m.downloads, i.views FROM file_meta m JOIN locker_items i ON i.id = m.item_id WHERE m.item_id = ?").bind(itemId).first<{ downloads: number; views: number }>(),
    db.prepare("SELECT COALESCE(SUM(views), 0) AS v, COALESCE(SUM(downloads), 0) AS d FROM file_stat_days WHERE item_id = ? AND day >= ?").bind(itemId, dayShift(todayTw(), -29)).first<{ v: number; d: number }>(),
  ]);
  return { views: m?.views ?? 0, downloads: m?.downloads ?? 0, views30: d?.v ?? 0, downloads30: d?.d ?? 0 };
}
/** 排程：每天的統計只留 400 天。 */
export const trimStatDays = (db: D1Database): Promise<unknown> => db.prepare("DELETE FROM file_stat_days WHERE day < ?").bind(dayShift(todayTw(), -400)).run().catch(() => undefined);

// ---------- 到期日 ----------

/** 管理頁「快到期與已到期」：已經過期的＋ 30 天內會到期的（依到期日由近到遠，最多 100 個）。 */
export async function expiringFiles(db: D1Database): Promise<FileExpiring[]> {
  const today = todayTw();
  const { results } = await db
    .prepare("SELECT i.id, i.name, m.expire_on FROM file_meta m JOIN locker_items i ON i.id = m.item_id WHERE m.expire_on != '' AND m.expire_on <= ? ORDER BY m.expire_on, i.id LIMIT 100")
    .bind(dayShift(today, 30))
    .all<{ id: string; name: string; expire_on: string }>();
  return results.map((r) => ({ id: r.id, name: r.name, expireOn: r.expire_on, expired: r.expire_on < today, daysLeft: Math.round((Date.parse(`${r.expire_on}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400_000) }));
}
