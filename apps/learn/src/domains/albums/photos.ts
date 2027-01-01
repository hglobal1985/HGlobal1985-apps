/** 照片：中心的封面和海報、食譜、課程的區塊都用這一份（表 photos）。誰可以加、可以刪，由各區先判斷好再叫這裡。 */
import { exifMore, exifOf, type Photo, rawExif, shotFields, type PhotoDayBy, type PhotoScope, twDay } from "../../shared.ts";
import { auditBy } from "../../kernel/audit.ts";
import type { Base } from "../../kernel/base.ts";
import { type Stmt, marks, rows, st } from "../../kernel/db.ts";
import { fail, newId } from "../../kernel/http.ts";
import type { Folder } from "../media/keys.ts";
import { type PicKind, keepImages, saveImage } from "../media/store.ts";
import { pubUrl } from "../catalog/index.ts";
import { newestFirst } from "./order.ts";
import { readLater } from "./texts.ts";

export type PhotoKind = "center" | "recipe" | "block";
export type PhotoUse = "cover" | "edm" | "photo";
export type PhotoRow = { id: string; kind: PhotoKind; target_id: string; use: PhotoUse; pos: number; file_key: string; video_key: string | null; seconds: number; width: number; height: number; by_id: string; created_at: string; text: string | null; scene: string | null; happened_on: string | null; album_id: string | null; title: string; scope: PhotoScope; /** 1＝不放進中心封面。 */ off_cover: number; /** 1＝中心封面每一輪都先播到。 */ must_cover: number; by_hand: number; /** 人自己填的日期。 */ day: string | null; /** 照片原檔的拍攝時間：2026/12/20 10:33。 */ taken: string | null };
export const PHOTOS = "SELECT p.id, p.kind, p.target_id, p.use, p.pos, p.file_key, p.video_key, p.seconds, p.width, p.height, p.by_id, p.created_at, t.text, t.scene, t.happened_on, p.album_id, p.title, p.scope, p.off_cover, p.must_cover, p.by_hand, p.day, p.info_json ->> 'taken' AS taken FROM photos p LEFT JOIN image_texts t ON t.image = p.file_key";

/** 這張照片是哪一天的（杜杜龍 2026-12-31）：自己填的 → 原檔的拍攝時間 → 圖上寫的活動日期 → 上傳那天。原檔本身一個字都不改，只記在資料庫。 */
export function dayOfPhoto(r: Pick<PhotoRow, "day" | "taken" | "happened_on" | "created_at">): { on: string; by: PhotoDayBy } {
  if (r.day) return { on: r.day, by: "set" };
  const taken = /^(\d{4})\/(\d{2})\/(\d{2})/.exec(r.taken ?? "");
  if (taken) return { on: `${taken[1]}-${taken[2]}-${taken[3]}`, by: "exif" };
  return r.happened_on ? { on: r.happened_on, by: "read" } : { on: twDay(Date.parse(r.created_at) || 0), by: "upload" };
}
/** 最新的在前；自己排過的那一本照排的。 */
export const sortPhotos = (list: readonly PhotoRow[]): PhotoRow[] => newestFirst(list, { day: (r) => dayOfPhoto(r).on, at: (r) => r.created_at, place: (r) => `${r.target_id}/${r.album_id ?? ""}`, hand: (r) => (r.by_hand ? r.pos : null) });
/** 設了只給誰看的：不給公開網址（pub.ts、clip.ts 也不認），改走會先看身分的那兩支（albums/shut.ts）。v＝換過圖就換網址。 */
const shutUrl = (r: PhotoRow, what: "pic" | "clip", key: string): string => `/api/v3/photos/${r.id}/${what}?v=${encodeURIComponent(key.slice(-12))}`;
const open = (r: PhotoRow): boolean => r.kind !== "center" || r.scope === "all";
/** 相簿短片的播放網址。 */
export const shortUrl = (key: string): string => `/api/v2/media/album?k=${encodeURIComponent(key)}`;
export function photoOf(r: PhotoRow): Photo {
  const { on, by } = dayOfPhoto(r);
  return { id: r.id, pic: { src: open(r) ? pubUrl(r.file_key) : shutUrl(r, "pic", r.file_key), ...(r.width && r.height ? { ratio: r.width / r.height } : {}) }, on, dayBy: by, text: [r.text, r.scene].filter(Boolean).join("\n"), at: r.created_at, ...(r.video_key ? { video: open(r) ? shortUrl(r.video_key) : shutUrl(r, "clip", r.video_key), seconds: r.seconds } : {}), ...(r.title ? { title: r.title } : {}), ...(r.album_id ? { album: r.album_id } : {}), ...(r.scope !== "all" ? { scope: r.scope } : {}), ...(r.by_hand ? { hand: true as const } : {}), ...(r.off_cover ? { off: true as const } : {}), ...(r.must_cover ? { must: true as const } : {}) };
}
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
function cleanInfo(v: string | null, data: ArrayBuffer): string {
  try {
    const own = JSON.parse(v ?? "{}") as Record<string, unknown>;
    // LINE、雲端檔案轉過來的沒有帶：收到的檔案裡還有拍攝時間就自己讀。
    const x: Record<string, unknown> = { ...(own.taken || own.saved ? own : { ...own, ...shotFields(exifOf(data)) }), ...exifMore(rawExif(data)) };
    return JSON.stringify(Object.fromEntries(Object.entries(x).filter(([k, y]) => /^\w{1,20}$/.test(k) && (typeof y === "number" || (typeof y === "string" && y.length <= 200))).slice(0, 30)));
  } catch {
    return "{}";
  }
}

/**
 * 收下一張照片：壓縮、存好，回照片編號和要放進 batch 的幾句。新的排在最後面；by＝誰傳的（LINE 傳來的也走這裡）。
 * info＝拍攝時間、相機、檔名（手機在壓縮之前讀好送來的 JSON）。
 */
export async function newPhoto(b: Base, by: string, data: ArrayBuffer, o: { kind: PhotoKind; target: string; use: PhotoUse; info?: string | null; /** 放進中心的哪一本相簿、給誰看。 */ album?: { id: string; scope: PhotoScope; off?: true } | null }): Promise<{ id: string; key: string; stmts: Stmt[] }> {
  const how = HOW[`${o.kind}.${o.use}`] ?? fail(404, "not_found", "找不到這個網址");
  const image = await saveImage(b, data, { ...how, id: o.target, by, exif: true });
  const id = newId("ph");
  return {
    id, key: image.key,
    stmts: [
      st(
        b.db,
        `INSERT INTO photos (id, kind, target_id, use, pos, file_key, width, height, bytes, info_json, by_id, created_at, album_id, scope, off_cover)
         SELECT ?1, ?2, ?3, ?4, COALESCE((SELECT MAX(pos) FROM photos WHERE kind = ?2 AND target_id = ?3 AND use = ?4), 0) + 1, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14`,
        id, o.kind, o.target, o.use, image.key, image.width, image.height, image.bytes, cleanInfo(o.info ?? null, data), by, b.now, o.album?.id ?? null, o.album?.scope ?? "all", o.album?.off ? 1 : 0,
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
/** 照這個順序排，記成自己排過的。 */
export const orderPhotos = (b: Base, kind: PhotoKind, target: string, use: PhotoUse, ids: readonly string[]): Stmt[] => [
  st(b.db, "UPDATE photos SET by_hand = 1, pos = (SELECT key FROM json_each(?1) WHERE value = photos.id) - json_array_length(?1) WHERE kind = ?2 AND target_id = ?3 AND use = ?4 AND id IN (SELECT value FROM json_each(?1))", JSON.stringify(ids), kind, target, use),
];
/** 恢復成最新的在前。 */
export const unorderPhotos = (b: Base, kind: PhotoKind, target: string, use: PhotoUse, album: string | null): Stmt => st(b.db, "UPDATE photos SET by_hand = 0 WHERE kind = ? AND target_id = ? AND use = ? AND album_id IS ?", kind, target, use, album);
