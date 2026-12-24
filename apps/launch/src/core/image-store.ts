/**
 * 封面、EDM、相簿、課表圖片：同內容只存一份＋刪圖一律經過安全檢查（杜杜龍 2026-12-20 檔案儲存統一第二、三項）。
 *
 * - 圖片位置（edm/、cover/、lesson/、album/、schedule/…）維持原樣不搬家（網址、公開讀圖路徑都不變），
 *   改成「同一張內容一樣的圖，全站只留一份」：背景工作找出內容一模一樣的圖，把所有引用改指向同一份，多出來的進「圖片回收桶」。
 * - 刪圖一律呼叫 dropImage：還有地方在用就不刪；沒人在用的先進圖片回收桶，30 天後才真的刪（期間改主意還救得回來）。
 *   哪些欄位算「在用」只看 cover-library.ts 的 IMAGE_REFS（唯一一份）。
 */
import { COVER_PREFIXES, IMAGE_REFS, imageRefCount } from "../cover-library.ts";
import type { D1Database, Env } from "../d1.ts";
import { hashOfObject } from "./file-blobs.ts";
import { pausedNow } from "./guard.ts";

export const IMAGE_TRASH_DAYS = 30;
const isCoverPath = (key: string) => COVER_PREFIXES.some((p) => key.startsWith(p));
const nowIso = () => new Date().toISOString();

/**
 * 安全刪圖：封面類圖片（COVER_PREFIXES）還有地方在用就不刪，沒人用的進圖片回收桶（30 天後自動刪）；
 * 其他位置（我的清單封面、背景圖…）照舊直接刪。
 */
export async function dropImage(env: Env, key: string | null | undefined, reason = "replaced"): Promise<void> {
  if (!key || !env.MEDIA) return;
  if (!isCoverPath(key)) {
    await env.MEDIA.delete(key).catch(() => undefined);
    return;
  }
  const db = env.DB;
  if ((await imageRefCount(db, key).catch(() => 1)) > 0) return;
  const bytes = (await Promise.resolve().then(() => env.MEDIA!.head(key)).catch(() => null))?.size ?? 0;
  const purgeAt = new Date(Date.now() + IMAGE_TRASH_DAYS * 86400_000).toISOString();
  await db.prepare("INSERT OR IGNORE INTO image_trash (r2_key, bytes, reason, purge_at) VALUES (?, ?, ?, ?)").bind(key, bytes, reason.slice(0, 40), purgeAt).run().catch(() => undefined);
}
/** 一次丟好幾張（null 自動略過）。 */
export async function dropImages(env: Env, keys: (string | null | undefined)[], reason?: string): Promise<void> {
  for (const k of new Set(keys)) await dropImage(env, k, reason);
}

/** LINE 上的「復原」還可能放回去的舊課表圖（復原期限內不能刪）。 */
async function heldByUndo(db: D1Database, key: string): Promise<boolean> {
  const r = await db.prepare("SELECT 1 AS x FROM line_undo WHERE purged = 0 AND undone_at IS NULL AND instr(data, ?) > 0 LIMIT 1").bind(JSON.stringify(key)).first().catch(() => null);
  return !!r;
}

/** 排程：圖片回收桶裡滿 30 天的真的刪掉（刪之前再確認一次沒人在用；又被拿去用的直接移出回收桶）。一輪最多 50 張。 */
export async function purgeImageTrash(env: Env, db: D1Database): Promise<number> {
  if (!env.MEDIA) return 0;
  const { results } = await db.prepare("SELECT r2_key FROM image_trash WHERE purge_at < ? ORDER BY purge_at LIMIT 50").bind(nowIso()).all<{ r2_key: string }>();
  let n = 0;
  for (const r of results) {
    if ((await imageRefCount(db, r.r2_key)) === 0 && !(await heldByUndo(db, r.r2_key))) {
      await env.MEDIA.delete(r.r2_key).catch(() => undefined);
      n++;
    }
    await db.prepare("DELETE FROM image_trash WHERE r2_key = ?").bind(r.r2_key).run();
  }
  return n;
}

export type ImageTrashRow = { key: string; bytes: number; reason: string; deletedAt: string; purgeAt: string; inUse: boolean };
export async function listImageTrash(db: D1Database): Promise<ImageTrashRow[]> {
  const { results } = await db.prepare("SELECT r2_key, bytes, reason, deleted_at, purge_at FROM image_trash ORDER BY deleted_at DESC LIMIT 300").all<{ r2_key: string; bytes: number; reason: string; deleted_at: string; purge_at: string }>();
  const out: ImageTrashRow[] = [];
  for (const r of results) out.push({ key: r.r2_key, bytes: r.bytes, reason: r.reason, deletedAt: r.deleted_at, purgeAt: r.purge_at, inUse: (await imageRefCount(db, r.r2_key)) > 0 });
  return out;
}
/** 從圖片回收桶救回（只是移出回收桶，不會自動放回原本的位置；封面庫的「沒人在用的圖」會再看到它，可以挑回去用）。 */
export async function restoreImages(db: D1Database, keys: string[]): Promise<number> {
  let n = 0;
  for (const k of keys.slice(0, 200)) n += (await db.prepare("DELETE FROM image_trash WHERE r2_key = ?").bind(k).run()).meta?.changes ?? 0;
  return n;
}

// ---------- 同內容只存一份 ----------

export type DedupeResult = { checked: number; merged: number; savedBytes: number };
type Obj = { key: string; size: number; etag: string; uploaded: number };

/** 列出所有封面類圖片（含大小、etag、上傳時間）。 */
async function listCoverObjects(env: Env): Promise<Obj[]> {
  const out: Obj[] = [];
  for (const prefix of COVER_PREFIXES) {
    let cursor: string | undefined;
    for (let i = 0; i < 50; i++) {
      const page = await env.MEDIA!.list({ prefix, cursor, limit: 1000 });
      for (const o of page.objects) out.push({ key: o.key, size: o.size, etag: o.etag ?? "", uploaded: o.uploaded ? new Date(o.uploaded).getTime() : 0 });
      if (!page.truncated) break;
      cursor = (page as { cursor?: string }).cursor;
    }
  }
  return out;
}
/** 這張圖的內容指紋（sha256；同一個 etag 算過就記住，不重算）。 */
async function hashOf(env: Env, db: D1Database, o: Obj): Promise<string | null> {
  const memo = await db.prepare("SELECT hash FROM image_hashes WHERE r2_key = ? AND etag = ?").bind(o.key, o.etag).first<{ hash: string }>();
  if (memo?.hash) return memo.hash;
  const h = await hashOfObject(env.MEDIA!, o.key).catch(() => null);
  if (!h) return null;
  await db.prepare("INSERT OR REPLACE INTO image_hashes (r2_key, etag, hash, bytes, checked_at) VALUES (?, ?, ?, ?, ?)").bind(o.key, o.etag, h.hash, h.bytes, nowIso()).run();
  return h.hash;
}
/** 把所有指向 from 的地方改指向 to（IMAGE_REFS 每個欄位）。 */
function repointStmts(db: D1Database, from: string, to: string) {
  return IMAGE_REFS.flatMap((r) => r.cols.map((c) => db.prepare(`UPDATE ${r.table} SET ${c} = ?1 WHERE ${c} = ?2`).bind(to, from)));
}

/**
 * 背景工作：找出「正在使用、內容一模一樣」的圖，全部改指向最早上傳的那一份，其餘進圖片回收桶（30 天後刪）。
 * 先用大小＋etag 篩出可能一樣的，再算 sha256 確認（不會把只是大小一樣的圖當成同一張）。
 * 沒人在用的圖不在這裡處理（封面庫「沒人在用的圖」管）。
 */
export async function dedupeImages(env: Env, db: D1Database, opt: { budgetMs?: number } = {}): Promise<DedupeResult> {
  const res: DedupeResult = { checked: 0, merged: 0, savedBytes: 0 };
  if (!env.MEDIA) return res;
  const until = Date.now() + (opt.budgetMs ?? 60_000);
  const { usedImageKeys } = await import("../cover-library.ts");
  const used = await usedImageKeys(db);
  const trashed = new Set((await db.prepare("SELECT r2_key FROM image_trash").all<{ r2_key: string }>()).results.map((r) => r.r2_key));
  const groups = new Map<string, Obj[]>();
  for (const o of await listCoverObjects(env)) {
    if (!used.has(o.key) || trashed.has(o.key) || !o.size) continue;
    const g = `${o.size}:${o.etag}`;
    groups.set(g, [...(groups.get(g) ?? []), o]);
  }
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    if (Date.now() > until || (await pausedNow())) break;
    const byHash = new Map<string, Obj[]>();
    for (const o of list) {
      const h = await hashOf(env, db, o);
      res.checked++;
      if (h) byHash.set(h, [...(byHash.get(h) ?? []), o]);
    }
    for (const same of byHash.values()) {
      if (same.length < 2) continue;
      same.sort((a, b) => a.uploaded - b.uploaded || a.key.localeCompare(b.key));
      const keep = same[0]!;
      for (const dup of same.slice(1)) {
        await db.batch([
          ...repointStmts(db, dup.key, keep.key),
          db.prepare("INSERT INTO image_dedupe_log (r2_key, kept_key, bytes) VALUES (?, ?, ?)").bind(dup.key, keep.key, dup.size),
        ]);
        await dropImage(env, dup.key, "dup");
        res.merged++;
        res.savedBytes += dup.size;
      }
    }
  }
  return res;
}

export type ImageStoreStatus = { trash: number; trashBytes: number; merged: number; savedBytes: number; lastRun: string | null };
export async function imageStoreStatus(db: D1Database): Promise<ImageStoreStatus> {
  const r = await db
    .prepare("SELECT (SELECT COUNT(*) FROM image_trash) AS t, (SELECT COALESCE(SUM(bytes), 0) FROM image_trash) AS tb, (SELECT COUNT(*) FROM image_dedupe_log) AS m, (SELECT COALESCE(SUM(bytes), 0) FROM image_dedupe_log) AS mb, (SELECT MAX(checked_at) FROM image_hashes) AS last")
    .first<{ t: number; tb: number; m: number; mb: number; last: string | null }>();
  return { trash: r?.t ?? 0, trashBytes: r?.tb ?? 0, merged: r?.m ?? 0, savedBytes: r?.mb ?? 0, lastRun: r?.last ?? null };
}
