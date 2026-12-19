/**
 * 檔案總管第二階段之一（杜杜龍 2026-12-19 第五批；規則見 docs/rules/file-manager.md「六之四」）：
 * 操作紀錄（file_log）、觀看與下載統計（locker_items.views、file_meta.downloads、file_stat_days）、素材到期日（file_meta.expire_on）。
 * 這個檔案不 import core/files.ts（files.ts 與 file-folders.ts 都要用到這裡）。
 */
import { FILE_TYPE_LABEL, FM_EXPIRE_NOTICE_DAYS, FM_OWNER, type FileExpiring, type FileLogAction, type FileLogRow, type FileSimilarGroup, type FileStats, type FileType, type FileUsage } from "../contract/files.ts";
import { notifyMerged } from "./base.ts";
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

/**
 * 排程（第六批）：到期日在 7 天內（或已經過了）而且還沒通知過的素材，通知「設定到期日的那個人」一次。
 * 同一個人同一天併成一則；改了到期日會再通知一次（expire_told 記的是「為哪一個日期通知過」）。回傳通知了幾個檔案。
 */
export async function notifyExpiring(db: D1Database): Promise<number> {
  const today = todayTw();
  const { results } = await db
    .prepare("SELECT i.id, i.name, m.expire_on, m.expire_by FROM file_meta m JOIN locker_items i ON i.id = m.item_id WHERE m.expire_on != '' AND m.expire_on <= ? AND m.expire_told != m.expire_on ORDER BY m.expire_on LIMIT 100")
    .bind(dayShift(today, FM_EXPIRE_NOTICE_DAYS))
    .all<{ id: string; name: string; expire_on: string; expire_by: string }>();
  if (!results.length) return 0;
  const stmts: D1PreparedStatement[] = [];
  for (const r of results) {
    if (r.expire_by) stmts.push(...notifyMerged(db, r.expire_by, "system", `fm-expire:${today}`, 24 * 60, "課程檔案下載有素材快到期了", `${r.name}（${r.expire_on < today ? "已過期" : r.expire_on === today ? "今天到期" : `${r.expire_on} 到期`}）`, "/admin/files", true));
    stmts.push(db.prepare("UPDATE file_meta SET expire_told = expire_on WHERE item_id = ? AND expire_on = ?").bind(r.id, r.expire_on));
  }
  for (let i = 0; i < stmts.length; i += 60) await db.batch(stmts.slice(i, i + 60));
  return results.length;
}

// ---------- 用量統計、疑似重複（第六批，管理頁） ----------

/** 用量統計：各分類、各品牌（依大小排）的檔案數、大小、觀看次數；近 30 天最多人看的 10 個檔案。連結不佔空間（bytes 0）。 */
export async function fileUsage(db: D1Database): Promise<FileUsage> {
  const since = dayShift(todayTw(), -29);
  const [t, b, top] = await Promise.all([
    db.prepare("SELECT m.ftype AS k, COUNT(*) AS files, COALESCE(SUM(i.bytes), 0) AS bytes, COALESCE(SUM(i.views), 0) AS views FROM file_meta m JOIN locker_items i ON i.id = m.item_id GROUP BY m.ftype").all<{ k: string; files: number; bytes: number; views: number }>(),
    db
      .prepare("SELECT fb.brand_id AS k, COALESCE(l.name, '') AS name, COUNT(*) AS files, COALESCE(SUM(i.bytes), 0) AS bytes, COALESCE(SUM(i.views), 0) AS views FROM file_brands fb JOIN locker_items i ON i.id = fb.item_id LEFT JOIN brand_logos l ON l.id = fb.brand_id GROUP BY fb.brand_id ORDER BY bytes DESC, files DESC LIMIT 60")
      .all<{ k: string; name: string; files: number; bytes: number; views: number }>(),
    db
      .prepare("SELECT d.item_id AS id, i.name, SUM(d.views) AS v, SUM(d.downloads) AS dl FROM file_stat_days d JOIN locker_items i ON i.id = d.item_id WHERE d.day >= ? GROUP BY d.item_id HAVING v > 0 OR dl > 0 ORDER BY v DESC, dl DESC LIMIT 10")
      .bind(since)
      .all<{ id: string; name: string; v: number; dl: number }>(),
  ]);
  return {
    types: t.results.map((r) => ({ key: r.k, name: FILE_TYPE_LABEL[r.k as FileType] ?? r.k, files: r.files, bytes: r.bytes, views: r.views })).sort((x, y) => y.bytes - x.bytes || y.files - x.files),
    brands: b.results.map((r) => ({ key: r.k, name: r.k ? r.name || "（已刪除的品牌）" : "未分類", files: r.files, bytes: r.bytes, views: r.views })),
    top: top.results.map((r) => ({ id: r.id, name: r.name, views30: r.v, downloads30: r.dl })),
  };
}
/**
 * 疑似重複：內容指紋不一樣（一樣的上傳時就已經擋下、不會存第二份），但看起來像同一份的檔案——
 * ① 檔名一模一樣（不分大小寫）；② 影片／聲音的長度（秒）與類型一樣、而且超過 30 秒（常見於同一支影片轉檔或壓縮過）。
 * 只提醒、不自動處理；最多 30 組、每組最多 6 個。
 */
export async function similarFiles(db: D1Database): Promise<FileSimilarGroup[]> {
  type G = { k: string; ids: string };
  const [byName, byLen] = await Promise.all([
    db.prepare("SELECT lower(i.name) AS k, group_concat(i.id) AS ids FROM locker_items i WHERE i.owner_sub = ? AND i.kind != 'link' GROUP BY lower(i.name) HAVING COUNT(*) > 1 ORDER BY MAX(i.created_at) DESC LIMIT 20").bind(FM_OWNER).all<G>(),
    db
      .prepare("SELECT m.ftype || ':' || i.duration_sec AS k, group_concat(i.id) AS ids FROM locker_items i JOIN file_meta m ON m.item_id = i.id WHERE i.owner_sub = ? AND m.ftype IN ('video', 'audio') AND i.duration_sec > 30 GROUP BY m.ftype, i.duration_sec HAVING COUNT(*) > 1 ORDER BY MAX(i.created_at) DESC LIMIT 20")
      .bind(FM_OWNER)
      .all<G>(),
  ]);
  const groups: { why: "name" | "length"; ids: string[] }[] = [];
  const seen = new Set<string>();
  for (const [why, list] of [["name", byName.results], ["length", byLen.results]] as const) {
    for (const g of list) {
      const ids = g.ids.split(",").slice(0, 6);
      const sig = [...ids].sort().join(",");
      if (seen.has(sig)) continue; // 檔名一樣、長度也一樣的只列一次
      seen.add(sig);
      groups.push({ why, ids });
    }
  }
  const picked = groups.slice(0, 30);
  const all = [...new Set(picked.flatMap((g) => g.ids))];
  const info = new Map<string, { id: string; name: string; bytes: number; created_at: string; created_name: string | null; duration_sec: number | null }>();
  for (let i = 0; i < all.length; i += 80) {
    const ch = all.slice(i, i + 80);
    const { results } = await db.prepare(`SELECT id, name, bytes, created_at, created_name, duration_sec FROM locker_items WHERE id IN (${ch.map(() => "?").join(", ")})`).bind(...ch).all<{ id: string; name: string; bytes: number; created_at: string; created_name: string | null; duration_sec: number | null }>();
    for (const r of results) info.set(r.id, r);
  }
  const mmss = (s: number) => `${Math.floor(s / 60)} 分 ${Math.round(s % 60)} 秒`;
  return picked
    .map((g) => {
      const items = g.ids.map((id) => info.get(id)).filter((x): x is NonNullable<typeof x> => !!x);
      return { why: g.why, label: g.why === "name" ? "檔名一樣" : `長度一樣（${mmss(items[0]?.duration_sec ?? 0)}）`, items: items.map((r) => ({ id: r.id, name: r.name, bytes: r.bytes, createdAt: r.created_at, byName: r.created_name ?? "" })) };
    })
    .filter((g) => g.items.length > 1);
}
