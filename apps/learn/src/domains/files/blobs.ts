/**
 * 同一份內容只存一份：指紋＝內容的 SHA-256（blobs 表）。檔案在儲存空間的位置一律讀 blobs.key，不要自己組。
 * 刪除交給 media/store.ts 的 dropFiles：還有任何一區在用就不動，沒人用的進回收桶 30 天。
 */
import type { R2Bucket } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { row, st, write } from "../../kernel/db.ts";
import { randomText } from "../../kernel/http.ts";
import { keepFiles } from "../media/store.ts";

export type Blob = { hash: string; key: string; thumb_key: string | null; bytes: number; type: string };
export const isHash = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);
export const blobOf = (b: Base, hash: string): Promise<Blob | null> => row<Blob>(b.db, "SELECT hash, key, thumb_key, bytes, type FROM blobs WHERE hash = ?", hash);

const hex = (buf: ArrayBuffer): string => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, "0")).join("");
/** 伺服器自己算指紋（邊讀邊算，大檔案不會塞滿記憶體）；沒有這個檔案回 null。 */
export async function hashOf(bucket: R2Bucket, key: string): Promise<{ hash: string; bytes: number } | null> {
  const obj = await bucket.get(key);
  if (!obj) return null;
  const DS = (crypto as unknown as { DigestStream?: new (alg: string) => WritableStream<Uint8Array> & { digest: Promise<ArrayBuffer> } }).DigestStream;
  if (!DS) return { hash: hex(await crypto.subtle.digest("SHA-256", await obj.arrayBuffer())), bytes: obj.size }; // 本機、測試
  const ds = new DS("SHA-256");
  await (obj.body as ReadableStream<Uint8Array>).pipeTo(ds);
  return { hash: hex(await ds.digest), bytes: obj.size };
}
/** 還沒算出指紋之前先放的位置。 */
export const tempKey = (ext: string): string => `blob/up/${Date.now().toString(36)}${randomText(16)}${ext ? `.${ext}` : ""}`;
/**
 * 把剛傳好的檔案收進來：全站已經有同一份就用原本那一份、把剛傳的刪掉；沒有就就地登記（不搬動，大檔案不用再複製一次）。
 */
export async function adopt(b: Base, key: string, type: string, by: string): Promise<Blob | null> {
  const got = await hashOf(b.env.MEDIA, key);
  if (!got) return null;
  await st(b.db, "INSERT OR IGNORE INTO blobs (hash, key, bytes, type, by_id, created_at) VALUES (?, ?, ?, ?, ?, ?)", got.hash, key, got.bytes, type, by, b.now).run();
  const had = (await blobOf(b, got.hash))!;
  if (had.key === key) return had;
  if (await b.env.MEDIA.head(had.key)) {
    await write(b.db, [keepFiles(b, [had.key])]); // 剛好在回收桶裡的拿出來
    await b.env.MEDIA.delete(key);
    return had;
  }
  // 有登記但檔案不見了（不應該發生）：改用剛傳的這一份，用到它的地方一起改。
  await write(b.db, [st(b.db, "UPDATE blobs SET key = ?, bytes = ? WHERE hash = ?", key, got.bytes, got.hash), st(b.db, "UPDATE attachments SET file_key = ? WHERE hash = ?", key, got.hash)]);
  return { ...had, key, bytes: got.bytes };
}
/** 已經在記憶體裡的內容（小檔案、伺服器自己做出來的）存進來。 */
export async function putBlob(b: Base, data: ArrayBuffer, type: string, by: string, ext = ""): Promise<Blob> {
  const hash = hex(await crypto.subtle.digest("SHA-256", data));
  const had = await blobOf(b, hash);
  if (had && (await b.env.MEDIA.head(had.key))) {
    await write(b.db, [keepFiles(b, [had.key])]);
    return had;
  }
  const key = tempKey(ext);
  await b.env.MEDIA.put(key, data, { httpMetadata: { contentType: type } });
  return (await adopt(b, key, type, by))!;
}
