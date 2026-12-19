/**
 * 檔案總管的底層檔案庫（杜杜龍 2026-12-19；規則見 docs/rules/file-manager.md）：同一份內容全站只存一份。
 * - 檔案存在雲端儲存的 `blob/指紋前兩碼/指紋`（指紋＝內容的 SHA-256），縮圖 `…/指紋.t.jpg`；資料表 file_blobs 一份內容一列。
 * - 「有幾個地方在用」每次都實際去數（項目 locker_items.blob_hash＋舊版 file_versions＋回收桶 file_trash），不存計數器，不會數錯。
 * - **數到 0 才刪檔，而且只刪 `blob/` 底下的檔案**（別的路徑一律不碰）。先用一句 SQL「沒有人在用才刪這一列」，刪成功才去刪雲端檔案。
 * 這個檔案不可以 import core/locker.ts（locker.ts 刪除檔案時要用到這裡）。
 */
import type { D1Database, Env, R2Bucket } from "../d1.ts";

export type BlobRow = { hash: string; r2_key: string; thumb_key: string | null; bytes: number; mime: string; created_by: string | null; created_at: string };
export const isHash = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);
export const blobKey = (hash: string) => `blob/${hash.slice(0, 2)}/${hash}`;
export const blobThumbKey = (hash: string) => `${blobKey(hash)}.t.jpg`;
/** 讀取網址允許的路徑（routes/locker.ts 的 /locker/raw 驗簽名時用）。 */
export const BLOB_KEY_RE = /^blob\/[0-9a-f]{2}\/[0-9a-f]{64}(\.t\.jpg)?$/;
export const blobRow = (db: D1Database, hash: string) => db.prepare("SELECT * FROM file_blobs WHERE hash = ?").bind(hash).first<BlobRow>();

const REFS = "(SELECT COUNT(*) FROM locker_items WHERE blob_hash = ?1) + (SELECT COUNT(*) FROM file_versions WHERE blob_hash = ?1) + (SELECT COUNT(*) FROM file_trash WHERE blob_hash = ?1)";
/** 這份內容目前有幾個地方在用。 */
export async function blobRefs(db: D1Database, hash: string): Promise<number> {
  return (await db.prepare(`SELECT ${REFS} AS n`).bind(hash).first<{ n: number }>())?.n ?? 0;
}
/** 沒有任何地方在用了就把這份內容刪掉（回傳有沒有真的刪）。還有人在用＝什麼都不做。 */
export async function releaseBlob(env: Env, db: D1Database, hash: string | null | undefined): Promise<boolean> {
  if (!isHash(hash)) return false;
  const row = await blobRow(db, hash);
  if (!row) return false;
  const res = await db.prepare(`DELETE FROM file_blobs WHERE hash = ?1 AND (${REFS}) = 0`).bind(hash).run();
  if (!res.meta?.changes) return false;
  if (env.MEDIA) for (const k of [row.r2_key, row.thumb_key]) if (k && k.startsWith("blob/")) await env.MEDIA.delete(k).catch(() => undefined);
  return true;
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
/** 伺服器自己算雲端檔案的指紋（邊讀邊算，不把整個檔案放進記憶體）；沒有這個檔案回 null。 */
export async function hashOfObject(bucket: R2Bucket, key: string): Promise<{ hash: string; bytes: number } | null> {
  const obj = await bucket.get(key);
  if (!obj) return null;
  const DS = (crypto as unknown as { DigestStream?: new (alg: string) => WritableStream<Uint8Array> & { digest: Promise<ArrayBuffer> } }).DigestStream;
  if (DS && obj.body) {
    const ds = new DS("SHA-256");
    await (obj.body as ReadableStream<Uint8Array>).pipeTo(ds);
    return { hash: hex(await ds.digest), bytes: obj.size };
  }
  // 本機與測試沒有邊讀邊算的功能：整個讀進來算。
  const data = await new Response(obj.body).arrayBuffer();
  return { hash: hex(await crypto.subtle.digest("SHA-256", data)), bytes: data.byteLength };
}
/** 登記一份內容（已經有就不動）。 */
export async function addBlob(db: D1Database, b: { hash: string; r2Key: string; bytes: number; mime: string; by: string | null }): Promise<void> {
  await db.prepare("INSERT OR IGNORE INTO file_blobs (hash, r2_key, bytes, mime, created_by) VALUES (?, ?, ?, ?, ?)").bind(b.hash, b.r2Key, b.bytes, b.mime, b.by).run();
}
/** 存這份內容的縮圖（JPEG），所有用到它的項目一起換上。 */
export async function setBlobThumb(env: Env, db: D1Database, hash: string, data: ArrayBuffer): Promise<string | null> {
  if (!env.MEDIA || !data.byteLength) return null;
  const key = blobThumbKey(hash);
  await env.MEDIA.put(key, data, { httpMetadata: { contentType: "image/jpeg" } });
  await db.batch([db.prepare("UPDATE file_blobs SET thumb_key = ? WHERE hash = ?").bind(key, hash), db.prepare("UPDATE locker_items SET thumb_key = ? WHERE blob_hash = ?").bind(key, hash)]);
  return key;
}
