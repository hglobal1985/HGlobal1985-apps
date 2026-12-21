/**
 * 檔案總管的底層檔案庫（杜杜龍 2026-12-19；規則見 docs/rules/file-manager.md）：同一份內容全站只存一份。
 * - 檔案存在雲端儲存的 `blob/指紋前兩碼/指紋`（指紋＝內容的 SHA-256），縮圖 `…/指紋.t.jpg`；資料表 file_blobs 一份內容一列。
 * - 「有幾個地方在用」每次都實際去數（項目 locker_items.blob_hash＋舊版 file_versions＋回收桶 file_trash＋課程教材檔案與附件），不存計數器，不會數錯。
 * - **數到 0 才刪檔，而且只刪 `blob/` 底下的檔案**（別的路徑一律不碰）。先用一句 SQL「沒有人在用才刪這一列」，刪成功才去刪雲端檔案。
 * 這個檔案不可以 import core/locker.ts（locker.ts 刪除檔案時要用到這裡）。
 */
import type { D1Database, Env, R2Bucket } from "../d1.ts";

export type BlobRow = { hash: string; r2_key: string; thumb_key: string | null; bytes: number; mime: string; created_by: string | null; created_at: string };
export const isHash = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);
export const blobKey = (hash: string) => `blob/${hash.slice(0, 2)}/${hash}`;
export const blobThumbKey = (hash: string) => `${blobKey(hash)}.t.jpg`;
/**
 * 每次換封面都用新檔名（杜杜龍 2026-12-19「很多簡報封面圖跟實際不符」）：縮圖網址在機房快取 2 天、瀏覽器快取 1 天，
 * 同一個檔名蓋掉新內容，大家看到的還是舊圖。檔名多一段版本（時間），網址跟著變，舊快取自然不會再被用到。
 */
export const freshThumbKey = (base: string) => `${base.replace(/(?:\.[0-9a-z]{1,12})?\.t\.jpg$/, "")}.${Date.now().toString(36)}.t.jpg`;
/** 讀取網址允許的路徑（routes/locker.ts 的 /locker/raw 驗簽名時用）。 */
export const BLOB_KEY_RE = /^blob\/(?:[0-9a-f]{2}\/[0-9a-f]{64}(?:\.[0-9a-z]{1,12})?(\.t\.jpg)?|up\/[\w-]{1,80}\/[\w-]{6,40}\.\w{1,8})$/;
/**
 * 還不知道指紋時的暫存位置（LINE 傳來的大檔、網頁分段上傳；杜杜龍 2026-12-19 第四批「會員雲頻道也共用底層檔案庫」）：
 * 先傳到 `blob/up/會員/編號.副檔名`，傳完算指紋再用 adoptBlob 收進檔案庫。路徑帶會員是為了分段上傳時擋住寫到別人的檔案。
 */
export const blobTempDir = (owner: string) => `blob/up/${owner.replace(/[^\w-]/g, "_").slice(0, 80)}`;
export const blobRow = (db: D1Database, hash: string) => db.prepare("SELECT * FROM file_blobs WHERE hash = ?").bind(hash).first<BlobRow>();

/**
 * 「有幾個地方在用」：檔案總管與雲頻道的項目、舊版、回收桶，加上**課程的教材檔案與附件**（杜杜龍 2026-12-21「檔案只存一份，
 * 刪除時只要還有別的地方在用就不影響實體檔案」）。新增任何會指到同一份內容的資料表，一定要加進這裡。
 */
const REFS_OF = (h: string) =>
  `(SELECT COUNT(*) FROM locker_items WHERE blob_hash = ${h}) + (SELECT COUNT(*) FROM file_versions WHERE blob_hash = ${h}) + (SELECT COUNT(*) FROM file_trash WHERE blob_hash = ${h}) + (SELECT COUNT(*) FROM lesson_attachments WHERE blob_hash = ${h}) + (SELECT COUNT(*) FROM lesson_extras WHERE blob_hash = ${h})`;
const REFS = REFS_OF("?1");
/** 沒有任何地方在用的實體檔案（後台「沒人在用的檔案」列出來）。 */
export const ORPHAN_BLOBS_SQL = `SELECT b.* FROM file_blobs b WHERE (${REFS_OF("b.hash")}) = 0`;
/** 所有指到這份內容的位置一起改（登記的位置換了時用）。 */
const moveKeyStmts = (db: D1Database, key: string, hash: string) => ["locker_items", "lesson_attachments", "lesson_extras"].map((t) => db.prepare(`UPDATE ${t} SET r2_key = ? WHERE blob_hash = ?`).bind(key, hash));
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
const sha256Hex = async (data: ArrayBuffer) => hex(await crypto.subtle.digest("SHA-256", data));
/** 把已經在記憶體裡的內容存進檔案庫：全站已經有同一份就不再存，直接用那一份。 */
export async function putBlobData(bucket: R2Bucket, db: D1Database, data: ArrayBuffer, mime: string, by: string | null): Promise<BlobRow> {
  const hash = await sha256Hex(data);
  const had = await blobRow(db, hash);
  if (had && (await bucket.head(had.r2_key).catch(() => null))) return had;
  await bucket.put(blobKey(hash), data, { httpMetadata: { contentType: mime } });
  // 有登記但雲端檔案不見了（不應該發生）：用手上的內容補回去，登記改指到新的位置。
  if (had) await db.prepare("UPDATE file_blobs SET r2_key = ?, bytes = ? WHERE hash = ?").bind(blobKey(hash), data.byteLength, hash).run();
  else await addBlob(db, { hash, r2Key: blobKey(hash), bytes: data.byteLength, mime, by });
  if (had) await db.batch(moveKeyStmts(db, blobKey(hash), hash));
  return (await blobRow(db, hash))!;
}
/**
 * 把剛傳到暫存位置的檔案收進檔案庫：算指紋，全站已經有同一份 → 用原本那一份；沒有 → 就地登記（不搬動，大檔不用再複製一次）。
 * 回傳的 spare＝「剛傳的這份用不到了」的位置（已經有同一份時）：**呼叫端把項目登記成功之後才刪**（dropSpare），
 * 萬一原本那一份剛好在這一瞬間被刪掉，還能用 reviveBlob 把剛傳的這份補登記回去，不會弄丟。找不到檔案回 null。只接受 `blob/up/` 底下的位置。
 */
export async function adoptBlob(bucket: R2Bucket, db: D1Database, key: string, mime: string, by: string | null): Promise<{ row: BlobRow; spare: string } | null> {
  if (!key.startsWith("blob/up/")) return null;
  const got = await hashOfObject(bucket, key);
  if (!got) return null;
  await addBlob(db, { hash: got.hash, r2Key: key, bytes: got.bytes, mime, by });
  let row = await blobRow(db, got.hash);
  if (row && row.r2_key !== key && !(await bucket.head(row.r2_key).catch(() => null))) {
    // 有登記但雲端檔案不見了（不應該發生）：改用剛傳的這一份。
    await db.batch([db.prepare("UPDATE file_blobs SET r2_key = ?, bytes = ? WHERE hash = ?").bind(key, got.bytes, got.hash), ...moveKeyStmts(db, key, got.hash)]);
    row = await blobRow(db, got.hash);
  }
  return row ? { row, spare: row.r2_key === key ? "" : key } : null;
}
/** 原本那一份剛好被刪掉了：把手上這份（spare）補登記回去。 */
export async function reviveBlob(db: D1Database, b: { hash: string; spare: string; bytes: number; mime: string; by: string | null }): Promise<BlobRow | null> {
  if (!b.spare.startsWith("blob/up/")) return null;
  await addBlob(db, { hash: b.hash, r2Key: b.spare, bytes: b.bytes, mime: b.mime, by: b.by });
  const row = await blobRow(db, b.hash);
  return row && row.r2_key === b.spare ? row : null;
}
/** 用不到的暫存檔刪掉（只刪 `blob/up/` 底下、而且確定沒有登記成任何一份內容的）。 */
export async function dropSpare(bucket: R2Bucket, db: D1Database, key: string): Promise<void> {
  if (!key.startsWith("blob/up/")) return;
  if (await db.prepare("SELECT 1 AS x FROM file_blobs WHERE r2_key = ? LIMIT 1").bind(key).first()) return;
  await bucket.delete(key).catch(() => undefined);
}
/** 存這份內容的縮圖（JPEG），所有用到它的項目一起換上。 */
export async function setBlobThumb(env: Env, db: D1Database, hash: string, data: ArrayBuffer): Promise<string | null> {
  if (!env.MEDIA || !data.byteLength) return null;
  const old = (await db.prepare("SELECT thumb_key FROM file_blobs WHERE hash = ?").bind(hash).first<{ thumb_key: string | null }>())?.thumb_key ?? null;
  const key = freshThumbKey(blobThumbKey(hash));
  await env.MEDIA.put(key, data, { httpMetadata: { contentType: "image/jpeg" } });
  await db.batch([db.prepare("UPDATE file_blobs SET thumb_key = ? WHERE hash = ?").bind(key, hash), db.prepare("UPDATE locker_items SET thumb_key = ? WHERE blob_hash = ?").bind(key, hash)]);
  if (old && old !== key && old.startsWith("blob/")) await env.MEDIA.delete(old).catch(() => undefined);
  return key;
}

/**
 * 刪除課程的教材檔案／附件之後（資料列已經刪掉）呼叫：`blob/` 底下的交給 releaseBlob（還有別的地方在用就不動），
 * 舊路徑（`file/…`）只有在沒有任何課程資料還指著它時才刪。回傳有沒有處理（true＝這把鑰匙是檔案庫或課程檔案）。
 */
export async function releaseCourseKey(env: Env, db: D1Database, key: string): Promise<boolean> {
  if (key.startsWith("blob/")) {
    const row = await db.prepare("SELECT hash FROM file_blobs WHERE r2_key = ?").bind(key).first<{ hash: string }>();
    if (row) await releaseBlob(env, db, row.hash);
    return true; // 沒登記的 blob 路徑一律不直接刪（交給「沒人在用的檔案」後台）
  }
  if (!key.startsWith("file/")) return false;
  const still = await db.prepare("SELECT 1 AS x FROM lesson_attachments WHERE r2_key = ?1 UNION ALL SELECT 1 FROM lesson_extras WHERE r2_key = ?1 LIMIT 1").bind(key).first();
  if (!still) await env.MEDIA?.delete(key).catch(() => undefined);
  return true;
}
