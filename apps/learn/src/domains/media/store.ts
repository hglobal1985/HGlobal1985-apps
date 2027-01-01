/** 存圖、收檔案：同一張圖只存一份；有人用就絕對不刪，沒人用的進回收桶 30 天（圖片、教材檔案、聲音都是同一個回收桶）。 */
import { DEFAULT_SHARED_UPLOAD, type SharedUploadSettings, readSharedUpload } from "../../../../../packages/server-shared/src/upload-settings.ts";
import { iso, rawExif, withExif } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { type Stmt, inChunks, inserts, many, marks, row, rows, st, write } from "../../kernel/db.ts";
import { fail, sha256 } from "../../kernel/http.ts";
import type { Job } from "../../kernel/jobs.ts";
import { type DbName, dbOf } from "../../kernel/tables.ts";
import { extOf, imageSize, realImage } from "./image.ts";
import { type Folder, canDrop, isPublic, newKey, pubUrl } from "./keys.ts";
import { readable, thumbsOf } from "./thumbs.ts";

/** cover 一般封面、edm 海報、center 中心首頁大圖、photo 人物照（不縮尺寸）、logo（保留透明背景）、album 相簿照片（AVIF）。 */
export type PicKind = "cover" | "edm" | "center" | "photo" | "logo" | "album";
export type SavedImage = { key: string; url: string; width: number; height: number; bytes: number };
const MAX = 25 * 1024 * 1024;

/** 上傳壓縮設定和繳作業共用同一份（KV 的 upload）；讀不到用預設。記一分鐘。 */
export async function uploadRules(b: Base): Promise<SharedUploadSettings> {
  const had = b.mem.note<SharedUploadSettings>("upload-rules");
  if (had) return had;
  const r = (await readSharedUpload(b.env.SHARED).catch(() => null)) ?? DEFAULT_SHARED_UPLOAD;
  b.mem.keep("upload-rules", r, 60_000);
  return r;
}

/** 壓縮成要存的樣子；壓不了、沒有變小就用原本的，不擋上傳。exif＝壓好以後接回去（只有 JPEG 放得進去，所以相簿的照片有 EXIF 就存 JPEG）。 */
export async function squeeze(b: Base, data: ArrayBuffer, kind: PicKind, exif: Uint8Array | null = null): Promise<{ data: ArrayBuffer; ext: string }> {
  const real = realImage(new Uint8Array(data, 0, Math.min(32, data.byteLength)))!;
  const same = { data, ext: extOf(real) };
  if (real === "gif" || !b.env.IMAGES) return same;
  const r = await uploadRules(b);
  const size = imageSize(new Uint8Array(data));
  const side = kind === "photo" ? 4096 : kind === "center" ? r.centerMaxSide : kind === "edm" ? r.edmMaxSide : r.imageMaxSide;
  const quality = kind === "center" ? r.centerQuality : kind === "edm" ? r.edmQuality : r.imageQuality;
  const long = size ? Math.max(size.width, size.height) : Infinity;
  const format = kind === "logo" ? (real === "avif" ? "webp" : real) : kind === "album" && !exif ? "avif" : "jpeg";
  // 手機已經壓好的（夠小、格式對）就不用再壓一次：又快，又不佔每月的縮圖張數。
  if (real === format && long <= side && data.byteLength <= (kind === "logo" ? 1024 : 400) * 1024) return same;
  try {
    const input = await readable(data, side);
    if (!input) return same;
    const out = await (await b.env.IMAGES.input(input.body).transform({ width: side, height: side, fit: "scale-down", ...(format === "png" || kind === "logo" ? {} : { background: "#ffffff" }) }).output({ format: `image/${format}`, ...(format === "png" ? {} : { quality }) })).response().arrayBuffer();
    return out.byteLength && (format !== real || long > side || out.byteLength < data.byteLength) ? { data: withExif(out, exif, true), ext: extOf(format as "jpeg") } : same;
  } catch (e) {
    console.error("壓縮圖片失敗，照原樣存：", e instanceof Error ? e.message : e);
    return same;
  }
}

/** 存一張圖，回它的鑰匙和網址。同一張圖、同一種規格已經有了就直接沿用。 */
export async function saveImage(b: Base, data: ArrayBuffer, o: { folder: Folder; id: string; kind: PicKind; by?: string; /** 相簿的照片：原檔的 EXIF 整段留著，下載也有（杜杜龍 2027-01-01）。 */ exif?: boolean }): Promise<SavedImage> {
  if (!data.byteLength) return fail(400, "empty", "沒有收到圖片，請再選一次");
  if (data.byteLength > MAX) return fail(413, "too_big", "圖片太大了，請選 25 MB 以內的");
  const real = realImage(new Uint8Array(data, 0, Math.min(32, data.byteLength)));
  if (!real) return fail(400, "not_image", "這個檔案不是可以用的圖片，請選 JPG、PNG 或 WebP");
  const hash = await sha256(data);
  const had = await row<{ key: string; bytes: number; width: number; height: number }>(b.db, "SELECT key, bytes, width, height FROM images WHERE hash = ? AND kind = ? LIMIT 1", hash, o.kind);
  if (had && (await b.env.MEDIA.head(had.key))) {
    await write(b.db, [keepFiles(b, [had.key]), st(b.db, "UPDATE images SET checked = 0, at = ? WHERE key = ?", b.now, had.key)]);
    return { ...had, url: pubUrl(had.key) };
  }
  const x = await squeeze(b, data, o.kind, o.exif ? rawExif(data) : null);
  const size = imageSize(new Uint8Array(x.data)) ?? { width: 0, height: 0 };
  const key = newKey(o.folder, o.id, x.ext);
  await b.env.MEDIA.put(key, x.data, { httpMetadata: { contentType: `image/${x.ext === "jpg" ? "jpeg" : x.ext}` } });
  await st(b.db, "INSERT OR REPLACE INTO images (key, hash, kind, bytes, width, height, by_id, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", key, hash, o.kind, x.data.byteLength, size.width, size.height, o.by ?? "", b.now).run();
  return { key, url: pubUrl(key), bytes: x.data.byteLength, ...size };
}

/** 這些檔案裡，現在還有人在用的（讀每一區 tables.ts 登記的 files 欄位，一欄都不會漏；聲音檔記在 media，有教材在用才算）。 */
export async function usedKeys(b: Base, keys: readonly string[]): Promise<Set<string>> {
  const { domains } = await import("../index.ts"); // 用的時候才載入：每一區也會用到這支，先載入會繞成一圈
  const cols = new Map<DbName, [from: string, col: string][]>();
  for (const d of domains) for (const [t, r] of Object.entries(d.tables)) for (const one of [...(r.files ?? []).map((c): [string, string] => [t, c]), ...(r.fileLists ?? []).map((c): [string, string] => [`${t} x, json_each(x.${c}) j`, "j.value"])]) cols.set(r.db ?? "db", [...(cols.get(r.db ?? "db") ?? []), one]);
  const found = await inChunks([...new Set(keys)], 90, async (part) => {
    const out: string[] = [];
    for (const [name, list] of cols) {
      const db = dbOf(b.env, name);
      const got = await many<{ k: string }[]>(db, ...list.map(([t, c]) => st(db, `SELECT ${c} k FROM ${t} WHERE ${c} IN (${marks(part.length)})`, ...part)));
      out.push(...got.flat().map((r) => r.k));
    }
    const sound = part.filter((k) => !isPublic(k)).map((k) => `r2:${k}`);
    if (sound.length) out.push(...(await rows<{ media_id: string }>(b.db, `SELECT DISTINCT media_id FROM lessons WHERE media_id IN (${marks(sound.length)})`, ...sound)).map((r) => r.media_id.slice(3)));
    return out;
  });
  return new Set(found);
}
/** 又要用了：從回收桶拿出來。 */
export const keepFiles = (b: Base, keys: (string | null | undefined)[]): Stmt | null => {
  const list = keys.filter((k): k is string => !!k);
  return list.length ? st(b.db, "DELETE FROM file_trash WHERE key IN (SELECT value FROM json_each(?))", JSON.stringify(list)) : null;
};
/** 為什麼收走。own＝會員雲端檔案裡的：後台的回收桶不列、不能打開、不能救（誰看得到由主人決定），時間到自己刪。 */
export type DropWhy = "replaced" | "deleted" | "unused" | "own";
/**
 * 換掉或刪掉圖、檔案之後叫它（放在回應後面做：c.after(dropFiles(…))）：還有別的地方在用就不動，沒人用的進回收桶，30 天後才真的刪。
 */
export async function dropFiles(b: Base, keys: (string | null | undefined)[], reason: DropWhy = "replaced", by = ""): Promise<number> {
  const list = [...new Set(keys)].filter((k): k is string => !!k && canDrop(k));
  if (!list.length) return 0;
  const used = await usedKeys(b, list);
  const gone = list.filter((k) => !used.has(k));
  const bytes = await Promise.all(gone.map((k) => b.env.MEDIA.head(k).then((h) => h?.size ?? 0, () => 0)));
  if (!gone.length) return 0;
  await write(b.db, inserts(b.db, "file_trash", ["key", "bytes", "reason", "by_id", "at", "purge_at"], gone.map((k, i) => [k, bytes[i]!, reason, by, b.now, iso(b.ms + 30 * 86_400_000)]), "OR IGNORE"));
  return gone.length;
}
/** 一樣的東西，圖片用這兩個名字也可以（中心、相簿那幾區在用）。 */
export { dropFiles as dropImages, keepFiles as keepImages };
/** 換一個地方放（公開、不公開之間）：先抄一份過去；舊的等資料改好了再叫 eraseOld。 */
export async function copyTo(b: Base, key: string, to: string): Promise<string> {
  const from = (await b.env.MEDIA.get(key)) ?? fail(404, "no_file", "這張照片的檔案不見了，請拿掉再重新上傳");
  await b.env.MEDIA.put(to, await from.arrayBuffer(), { httpMetadata: { contentType: from.httpMetadata?.contentType ?? "image/jpeg" } });
  return to;
}
/** 收起來的照片，原來的網址要馬上打不開：不進回收桶，沒有別的地方在用就直接刪（連縮圖）。 */
export async function eraseOld(b: Base, keys: (string | null)[]): Promise<void> {
  const list = [...new Set(keys)].filter((k): k is string => !!k);
  const used = await usedKeys(b, list);
  const gone = list.filter((k) => !used.has(k));
  for (const k of gone) await eraseFile(b, k);
  if (gone.length) await write(b.db, forgetFiles(b, gone));
}
/** 真的刪掉一個檔案；圖片連它的縮圖一起。 */
export async function eraseFile(b: Base, key: string): Promise<void> {
  const small = isPublic(key) ? (await b.env.MEDIA.list({ prefix: thumbsOf(key), limit: 100 })).objects.map((o) => o.key) : [];
  const thumb = key.startsWith("blob/") ? (await row<{ thumb_key: string | null }>(b.db, "SELECT thumb_key FROM blobs WHERE key = ?", key))?.thumb_key : null;
  await b.env.MEDIA.delete([key, ...small, ...(thumb ? [thumb] : [])]);
}

/** 檔案真的刪掉之後，記著它的那幾列也拿掉。 */
export const forgetFiles = (b: Base, keys: readonly string[]): Stmt[] => {
  const list = JSON.stringify(keys);
  return keys.length
    ? [
        st(b.db, "DELETE FROM images WHERE key IN (SELECT value FROM json_each(?))", list),
        st(b.db, "DELETE FROM blobs WHERE key IN (SELECT value FROM json_each(?))", list),
        st(b.db, "DELETE FROM media WHERE id IN (SELECT 'r2:' || value FROM json_each(?))", list),
      ]
    : [];
};
/** 每天：回收桶滿 30 天的真的刪掉；刪之前再看一次，又有人用的拿出來。 */
export async function purgeTrash(j: Job): Promise<{ note: string }> {
  let n = 0;
  while (j.left() > 60_000) {
    const list = (await many<{ key: string }[]>(j.db, st(j.db, "SELECT key FROM file_trash WHERE purge_at < ? ORDER BY purge_at LIMIT 50", j.now)))[0]!.map((r) => r.key);
    if (!list.length) break;
    const used = await usedKeys(j, list);
    const gone = list.filter((k) => !used.has(k));
    for (const k of gone) await eraseFile(j, k);
    await write(j.db, [st(j.db, `DELETE FROM file_trash WHERE key IN (${marks(list.length)})`, ...list), ...forgetFiles(j, gone)]);
    n += gone.length;
  }
  return { note: `刪掉 ${n} 個` };
}
/** 每天：上傳七天了還沒有放進任何地方的圖（選了又取消的），放進回收桶。 */
export async function sweepNew(j: Job): Promise<{ note: string }> {
  let n = 0;
  while (j.left() > 60_000) {
    const list = (await many<{ key: string }[]>(j.db, st(j.db, "SELECT key FROM images WHERE checked = 0 AND at < ? ORDER BY at LIMIT 80", iso(j.ms - 7 * 86_400_000))))[0]!.map((r) => r.key);
    if (!list.length) break;
    n += await dropFiles(j, list, "unused");
    await write(j.db, [st(j.db, `UPDATE images SET checked = 1 WHERE key IN (${marks(list.length)})`, ...list)]);
  }
  return { note: `沒用到的 ${n} 張` };
}
