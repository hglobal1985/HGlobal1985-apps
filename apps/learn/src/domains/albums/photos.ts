/** 照片：中心的封面和海報、食譜、課程的區塊都用這一份（表 photos）。誰可以加、可以刪，由各區先判斷好再叫這裡。 */
import type { Photo, PhotoScope } from "../../shared.ts";
import { auditBy } from "../../kernel/audit.ts";
import type { Base } from "../../kernel/base.ts";
import { type Stmt, marks, rows, st } from "../../kernel/db.ts";
import { fail, newId } from "../../kernel/http.ts";
import type { Folder } from "../media/keys.ts";
import { type PicKind, keepImages, saveImage } from "../media/store.ts";
import { pubUrl } from "../catalog/index.ts";
import { readLater } from "./texts.ts";

export type PhotoKind = "center" | "recipe" | "block";
export type PhotoUse = "cover" | "edm" | "photo";
export type PhotoRow = { id: string; kind: PhotoKind; target_id: string; use: PhotoUse; pos: number; file_key: string; video_key: string | null; seconds: number; width: number; height: number; by_id: string; created_at: string; text: string | null; scene: string | null; happened_on: string | null; album_id: string | null; title: string; scope: PhotoScope };
export const PHOTOS = "SELECT p.id, p.kind, p.target_id, p.use, p.pos, p.file_key, p.video_key, p.seconds, p.width, p.height, p.by_id, p.created_at, t.text, t.scene, t.happened_on, p.album_id, p.title, p.scope FROM photos p LEFT JOIN image_texts t ON t.image = p.file_key";

/** 相簿短片的播放網址。 */
export const shortUrl = (key: string): string => `/api/v2/media/album?k=${encodeURIComponent(key)}`;
export const photoOf = (r: PhotoRow): Photo => ({ id: r.id, pic: { src: pubUrl(r.file_key), ...(r.width && r.height ? { ratio: r.width / r.height } : {}) }, on: r.happened_on, text: [r.text, r.scene].filter(Boolean).join("\n"), at: r.created_at, ...(r.video_key ? { video: shortUrl(r.video_key), seconds: r.seconds } : {}), ...(r.title ? { title: r.title } : {}), ...(r.album_id ? { album: r.album_id } : {}), ...(r.scope !== "all" ? { scope: r.scope } : {}) });
export const photosOf = (b: Base, kind: PhotoKind, ids: readonly string[]): Promise<PhotoRow[]> => (ids.length ? rows<PhotoRow>(b.db, `${PHOTOS} WHERE p.kind = ? AND p.target_id IN (${marks(ids.length)}) ORDER BY p.use, p.pos, p.created_at`, kind, ...ids) : Promise.resolve([]));
export const photoById = async (b: Base, id: string): Promise<PhotoRow | null> => (await rows<PhotoRow>(b.db, `${PHOTOS} WHERE p.id = ?`, id))[0] ?? null;

/** 哪一種照片放在哪個資料夾、照哪一種規格壓。 */
const HOW: Record<string, { folder: Folder; kind: PicKind }> = {
  "center.cover": { folder: "center", kind: "center" },
  "center.edm": { folder: "album", kind: "edm" },
  "recipe.photo": { folder: "album", kind: "album" },
  "block.photo": { folder: "album", kind: "album" },
};
/** 只留用得到的照片資訊，太長的切掉。 */
function cleanInfo(v: string | null): string {
  try {
    const x = JSON.parse(v ?? "{}") as Record<string, unknown>;
    return JSON.stringify(Object.fromEntries(Object.entries(x).filter(([k, y]) => /^\w{1,20}$/.test(k) && (typeof y === "number" || (typeof y === "string" && y.length <= 200))).slice(0, 20)));
  } catch {
    return "{}";
  }
}

/**
 * 收下一張照片：壓縮、存好，回照片編號和要放進 batch 的幾句。新的排在最後面；by＝誰傳的（LINE 傳來的也走這裡）。
 * info＝拍攝時間、相機、檔名（手機在壓縮之前讀好送來的 JSON）。
 */
export async function newPhoto(b: Base, by: string, data: ArrayBuffer, o: { kind: PhotoKind; target: string; use: PhotoUse; info?: string | null; /** 放進中心的哪一本相簿、給誰看。 */ album?: { id: string; scope: PhotoScope } | null }): Promise<{ id: string; key: string; stmts: Stmt[] }> {
  const how = HOW[`${o.kind}.${o.use}`] ?? fail(404, "not_found", "找不到這個網址");
  const image = await saveImage(b, data, { ...how, id: o.target, by });
  const id = newId("ph");
  return {
    id, key: image.key,
    stmts: [
      st(
        b.db,
        `INSERT INTO photos (id, kind, target_id, use, pos, file_key, width, height, bytes, info_json, by_id, created_at, album_id, scope)
         SELECT ?1, ?2, ?3, ?4, COALESCE((SELECT MAX(pos) FROM photos WHERE kind = ?2 AND target_id = ?3 AND use = ?4), 0) + 1, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13`,
        id, o.kind, o.target, o.use, image.key, image.width, image.height, image.bytes, cleanInfo(o.info ?? null), by, b.now, o.album?.id ?? null, o.album?.scope ?? "all",
      ),
      readLater(b, image.key, o.use === "edm" ? "poster" : "photo"),
      auditBy(b, by, "photo.add", o.kind, o.target, o.use),
    ],
  };
}
/** 整列抄起來（復原用）。 */
export const wholePhotos = (b: Base, ids: readonly string[]): Promise<Record<string, string | number | null>[]> => rows(b.db, `SELECT * FROM photos WHERE id IN (${marks(ids.length)})`, ...ids);
/** 復原：照片放回原本的位置，圖和短片從回收桶拿出來。 */
export function putBackPhotos(b: Base, list: readonly Record<string, string | number | null>[]): (Stmt | null)[] {
  return [...list.map((r) => st(b.db, `INSERT OR IGNORE INTO photos (${Object.keys(r).join(", ")}) VALUES (${marks(Object.keys(r).length)})`, ...Object.values(r))), keepImages(b, list.flatMap((r) => [String(r.file_key), r.video_key as string | null]))];
}
/** 照這個順序排；沒寫到的留在後面。 */
export const orderPhotos = (b: Base, kind: PhotoKind, target: string, use: PhotoUse, ids: readonly string[]): Stmt[] =>
  ids.slice(0, 90).map((id, i) => st(b.db, "UPDATE photos SET pos = ? WHERE id = ? AND kind = ? AND target_id = ? AND use = ?", i + 1 - ids.length, id, kind, target, use));
