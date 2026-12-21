/**
 * 沒人在用的檔案（杜杜龍 2026-12-21；規則見 docs/rules/file-manager.md「檔案只存一份」）：
 * 「有沒有在用」一律照 core/file-blobs.ts 的 REFS 數（課程教材檔案與附件、檔案總管、雲頻道、舊版、回收桶），刪除前伺服器會再數一次。
 */
import type { D1Database, Env } from "../d1.ts";
import { FM_OWNER, type UnusedFiles } from "../contract/files.ts";
import { ORPHAN_BLOBS_SQL, releaseBlob, type BlobRow } from "./file-blobs.ts";

const LIST = 300;
export async function unusedFiles(db: D1Database): Promise<UnusedFiles> {
  const libSql = `FROM locker_items i WHERE i.owner_sub = ? AND i.kind != 'link' AND NOT EXISTS (SELECT 1 FROM file_uses u WHERE u.item_id = i.id)`;
  const [blobs, bsum, legacy, lsum, lib, libn] = await Promise.all([
    db.prepare(`${ORPHAN_BLOBS_SQL} ORDER BY b.created_at DESC LIMIT ${LIST}`).all<BlobRow>(),
    db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(bytes), 0) AS b FROM (${ORPHAN_BLOBS_SQL})`).first<{ n: number; b: number }>(),
    db.prepare(`SELECT r2_key, name, bytes, at FROM file_legacy ORDER BY at DESC LIMIT ${LIST}`).all<{ r2_key: string; name: string; bytes: number; at: string }>(),
    db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(bytes), 0) AS b FROM file_legacy").first<{ n: number; b: number }>(),
    db.prepare(`SELECT i.id, i.name, i.bytes, i.created_at ${libSql} ORDER BY i.created_at DESC LIMIT ${LIST}`).bind(FM_OWNER).all<{ id: string; name: string; bytes: number; created_at: string }>(),
    db.prepare(`SELECT COUNT(*) AS n ${libSql}`).bind(FM_OWNER).first<{ n: number }>(),
  ]);
  // 沒人在用的實體檔案已經沒有名稱：用當初盤點時記下的課程檔名補上（找得到的話）。
  const names = new Map<string, string>();
  const hashes = blobs.results.map((r) => r.hash);
  for (let i = 0; i < hashes.length; i += 80) {
    const part = hashes.slice(i, i + 80);
    const { results } = await db.prepare(`SELECT hash, name FROM file_legacy WHERE hash IN (${part.map(() => "?").join(",")})`).bind(...part).all<{ hash: string; name: string }>();
    for (const r of results) names.set(r.hash, r.name);
  }
  return {
    blobs: blobs.results.map((r) => ({ hash: r.hash, mime: r.mime, bytes: r.bytes, at: r.created_at, name: names.get(r.hash) ?? "" })),
    blobTotal: bsum?.n ?? 0,
    blobBytes: bsum?.b ?? 0,
    legacy: legacy.results.map((r) => ({ key: r.r2_key, name: r.name, bytes: r.bytes, at: r.at })),
    legacyTotal: lsum?.n ?? 0,
    legacyBytes: lsum?.b ?? 0,
    library: lib.results.map((r) => ({ id: r.id, name: r.name, bytes: r.bytes, at: r.created_at })),
    libraryTotal: libn?.n ?? 0,
  };
}
/** 刪一份沒人在用的實體檔案（還有人在用＝不動，回 false）。 */
export const dropUnusedBlob = (env: Env, db: D1Database, hash: string) => releaseBlob(env, db, hash);
/**
 * 刪以前存兩份留下的舊檔：只刪 `file/` 底下、沒有任何課程資料還指著它、而且檔案庫裡同一份內容還在的。回傳刪了幾個。
 * key 不給＝全部（每次最多 200 個）。
 */
export async function dropLegacy(env: Env, db: D1Database, key?: string): Promise<number> {
  const { results } = key
    ? await db.prepare("SELECT r2_key, hash FROM file_legacy WHERE r2_key = ?").bind(key).all<{ r2_key: string; hash: string }>()
    : await db.prepare("SELECT r2_key, hash FROM file_legacy LIMIT 200").all<{ r2_key: string; hash: string }>();
  let n = 0;
  for (const r of results) {
    if (!r.r2_key.startsWith("file/")) continue;
    const used = await db.prepare("SELECT 1 AS x FROM lesson_attachments WHERE r2_key = ?1 UNION ALL SELECT 1 FROM lesson_extras WHERE r2_key = ?1 LIMIT 1").bind(r.r2_key).first();
    if (used) {
      await db.prepare("DELETE FROM file_legacy WHERE r2_key = ?").bind(r.r2_key).run(); // 又被課程用回去了：不是多餘的，從清單拿掉
      continue;
    }
    const blob = await db.prepare("SELECT r2_key FROM file_blobs WHERE hash = ?").bind(r.hash).first<{ r2_key: string }>();
    if (!blob || !(await env.MEDIA?.head(blob.r2_key).catch(() => null))) continue; // 檔案庫那一份不在＝這是唯一的一份，不刪
    await env.MEDIA?.delete(r.r2_key);
    await db.prepare("DELETE FROM file_legacy WHERE r2_key = ?").bind(r.r2_key).run();
    n++;
  }
  return n;
}
