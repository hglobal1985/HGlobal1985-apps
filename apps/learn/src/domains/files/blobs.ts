/**
 * 同一份內容只存一份：指紋＝內容的 SHA-256（blobs 表）。檔案在儲存空間的位置一律讀 blobs.key，不要自己組。
 * 刪除交給 media/store.ts 的 dropFiles：還有任何一區在用就不動，沒人用的進回收桶 30 天。
 */
import type { R2Bucket } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { row, run, st, write } from "../../kernel/db.ts";
import { fail, randomText } from "../../kernel/http.ts";
import { dropFiles, keepFiles } from "../media/store.ts";
import { makeSoon, wantPreview } from "../previews/queue.ts";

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
  const [fresh] = await write(b.db, [
    st(b.db, "INSERT OR IGNORE INTO blobs (hash, key, bytes, type, by_id, created_at) VALUES (?, ?, ?, ?, ?, ?)", got.hash, key, got.bytes, type, by, b.now),
    wantPreview(b, { hash: got.hash, key, type }),
  ]);
  if (fresh) b.after(makeSoon(b), "排檔案的封面和文字");
  const had = (await blobOf(b, got.hash))!;
  if (had.key === key) return had;
  if (await b.env.MEDIA.head(had.key)) {
    await write(b.db, [keepFiles(b, [had.key])]); // 剛好在回收桶裡的拿出來
    await b.env.MEDIA.delete(key);
    return had;
  }
  // 有登記但檔案不見了（不應該發生）：改用剛傳的這一份，用到它的地方一起改。
  await write(b.db, [st(b.db, "UPDATE blobs SET key = ?, bytes = ? WHERE hash = ?", key, got.bytes, got.hash), st(b.db, "UPDATE attachments SET file_key = ? WHERE hash = ?", key, got.hash), st(b.db, "UPDATE locker_files SET file_key = ? WHERE hash = ?", key, got.hash), st(b.db, "UPDATE center_files SET file_key = ? WHERE hash = ?", key, got.hash)]);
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
/** 這份內容的縮圖（JPEG）：同一份只做一次，已經有了就不換。 */
export async function setThumb(b: Base, hash: string, data: ArrayBuffer): Promise<void> {
  const key = `blob/t/${randomText(20)}.jpg`;
  await b.env.MEDIA.put(key, data, { httpMetadata: { contentType: "image/jpeg" } });
  if (!(await run(b.db, "UPDATE blobs SET thumb_key = ? WHERE hash = ? AND thumb_key IS NULL", key, hash))) await b.env.MEDIA.delete(key);
}

/** 換一張縮圖（AI 挑的那一格）：舊的沒有別的地方在用才收走。 */
export async function swapThumb(b: Base, hash: string, data: ArrayBuffer): Promise<void> {
  const old = await blobOf(b, hash);
  if (!old) return;
  const key = `blob/t/${randomText(20)}.jpg`;
  await b.env.MEDIA.put(key, data, { httpMetadata: { contentType: "image/jpeg" } });
  await run(b.db, "UPDATE blobs SET thumb_key = ? WHERE hash = ?", key, hash);
  if (old.thumb_key) b.after(dropFiles(b, [old.thumb_key]), "收舊縮圖");
}

const PART = 8 * 1024 * 1024;
/**
 * 從別的地方抓來的檔案，一邊讀一邊存（不把整個檔案放進記憶體）；存好再交給 adopt 收進檔案庫。
 * 超過 max、中途斷掉就清乾淨再丟出錯誤。回總共幾個位元組。
 */
export async function pour(b: Base, key: string, body: ReadableStream<Uint8Array>, type: string, max: number): Promise<number> {
  const bucket = b.env.MEDIA;
  const reader = body.getReader();
  const buf = new Uint8Array(PART);
  let [filled, total] = [0, 0];
  let up: Awaited<ReturnType<R2Bucket["createMultipartUpload"]>> | null = null;
  const parts: { partNumber: number; etag: string }[] = [];
  const flush = async () => {
    up ??= await bucket.createMultipartUpload(key, { httpMetadata: { contentType: type } });
    parts.push({ partNumber: parts.length + 1, etag: (await up.uploadPart(parts.length + 1, buf.slice(0, filled).buffer)).etag });
    filled = 0;
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > max) return fail(413, "too_big", `檔案超過單檔上限 ${Math.round(max / 1024 / 1024)}MB`);
      for (let at = 0; at < value.byteLength; ) {
        const n = Math.min(PART - filled, value.byteLength - at);
        buf.set(value.subarray(at, at + n), filled);
        filled += n;
        at += n;
        if (filled === PART) await flush();
      }
    }
    if (!total) return fail(400, "empty", "檔案是空的");
    if (!up) await bucket.put(key, buf.slice(0, filled).buffer, { httpMetadata: { contentType: type } });
    else {
      if (filled) await flush();
      await (up as { complete: (p: typeof parts) => Promise<unknown> }).complete(parts);
    }
    return total;
  } catch (e) {
    await reader.cancel().catch(() => undefined);
    await (up as { abort: () => Promise<unknown> } | null)?.abort().catch(() => undefined);
    throw e;
  }
}
