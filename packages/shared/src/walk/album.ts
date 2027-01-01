/** 相簿：把全站的海報、課表、封面、照片集中在一起看。只能看，要換照片到原本的地方換。 */
import type { Pic } from "../content.ts";

export const ALBUM_GROUPS = { edm: "中心EDM", schedule: "中心課表", cover: "中心封面照片", series: "系列封面照片", course: "課程封面照片", block: "課程相簿", person: "人物封面照" } as const;
export type AlbumGroupKey = keyof typeof ALBUM_GROUPS;
export type AlbumGroupSet = { key: AlbumGroupKey; title: string; hidden: boolean };
/** 後台可以改名字、順序、藏起來；少的補在後面。 */
export function cleanAlbumGroups(v: unknown): AlbumGroupSet[] {
  const had = new Map<string, AlbumGroupSet>();
  for (const x of (Array.isArray(v) ? v : []) as Partial<AlbumGroupSet>[])
    if (x?.key && x.key in ALBUM_GROUPS && !had.has(x.key)) had.set(x.key, { key: x.key, title: (typeof x.title === "string" && x.title.trim().slice(0, 12)) || ALBUM_GROUPS[x.key], hidden: x.hidden === true });
  for (const key of Object.keys(ALBUM_GROUPS) as AlbumGroupKey[]) if (!had.has(key)) had.set(key, { key, title: ALBUM_GROUPS[key], hidden: false });
  return [...had.values()];
}
/** 這兩類一個資料夾只有一張：直接把照片排出來，不用多點一次。 */
export const ALBUM_FLAT: ReadonlySet<AlbumGroupKey> = new Set(["series", "course"]);
/** 怎麼排：set＝最新的在前，管理的人自己排過的那一本照他排的（domains/albums/order.ts）、on＝哪一天的、at＝上傳時間；-old＝舊的在前面。 */
export const ALBUM_SORTS = { set: "最新的在前面（自己排過的照排的）", on: "日期，新的在前面", "on-old": "日期，舊的在前面", at: "上傳時間，新的在前面", "at-old": "上傳時間，舊的在前面" } as const;
export type AlbumSort = keyof typeof ALBUM_SORTS;
/** 每一類可以選的排法，第一個是一開始的樣子。 */
export const albumSorts = (key: AlbumGroupKey): AlbumSort[] => (key === "edm" ? ["set", "on", "on-old", "at", "at-old"] : key === "schedule" ? ["on", "on-old"] : key === "course" ? ["on", "at", "at-old"] : key === "block" || key === "cover" ? ["set", "on", "on-old", "at", "at-old"] : ["at", "at-old"]);
/** 資料夾的網址名稱：中文、英文、數字、連字號；空白和會讓網址壞掉的符號換成連字號。和舊網站同一套，舊連結才打得開。 */
export const albumSlug = (name: string): string =>
  name.normalize("NFKC").trim().replace(/[\s/\\?#%&=+:;,.'"`<>|*[\]{}()！？、，。：；「」『』（）]+/g, "-").replace(/-{2,}/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/g, "");

export type AlbumGroup = { key: AlbumGroupKey; title: string; path: string; folders: number; photos: number; pics: Pic[] };
export type AlbumFolder = { path: string; title: string; sub: string; count: number; pics: Pic[]; /** 最近一次活動、最近一次上傳。 */ on: string | null; at: string; /** 這些照片原本在哪一頁（中心、課程、系列）。 */ from: { title: string; path: string } | null };
export type AlbumShot = {
  id: string;
  path: string;
  pic: Pic;
  /** 短片：播放網址和長度。 */
  video: string | null;
  seconds: number;
  /** 哪裡的照片：「示範中心・2026年12月課表」。 */
  title: string;
  on: string | null;
  at: string;
  /** 海報：這一場有重播可以看，按了去這裡。 */
  replay?: string;
};
/** GET /albums：latest＝最新上架的 24 張。 */
export type AlbumHome = { groups: AlbumGroup[]; latest: AlbumShot[] };
/** GET /albums/at?path=edm/示範中心&sort=&after=：open＝網址指到的那一張；next＝還有下一段。 */
export type AlbumPage = { group: AlbumGroup; folders: AlbumFolder[]; folder: AlbumFolder | null; items: AlbumShot[]; open: string | null; next: string | null };
export type AlbumSearch = { folders: AlbumFolder[]; items: AlbumShot[]; more: boolean };
/** 照片資訊：第一段是「用在哪裡」，按了可以過去。 */
export type ShotInfo = {
  id: string;
  from: { title: string; path: string } | null;
  lines: [label: string, value: string][];
  /** 圖上的字、照欄位整理好的字、看圖說是什麼場面。 */
  text: string;
  fields: [name: string, value: string][];
  scene: string;
  views: number;
  likes: number;
  liked: boolean;
};
