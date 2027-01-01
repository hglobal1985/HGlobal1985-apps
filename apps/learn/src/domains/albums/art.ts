/** 課程、系列的海報（可以很多張，杜杜龍 2027-01-01）：要讀字、量寬高的是哪幾張，相簿和輪播裡每一張叫什麼。 */
import { type AlbumShot, type ArtReel, artKeys, type Pic, type ReelShow } from "../../shared.ts";
import { type Art, pubUrl } from "../catalog/index.ts";

/** 課程的每一張海報（直式封面和其他的）：SQL，一欄 image。 */
export const COURSE_ART = "SELECT edm_key AS image FROM courses WHERE edm_key IS NOT NULL UNION SELECT j.value FROM courses c, json_each(c.posters_json) j";
/** 再加上系列的。 */
export const ALL_ART = `${COURSE_ART} UNION SELECT edm_key FROM series WHERE edm_key IS NOT NULL UNION SELECT j.value FROM series s, json_each(s.posters_json) j`;

/** 沒量過大小的海報當成一般的直式。 */
export const TALL = 0.71;
/** 圖片鑰匙 → 寬÷高（centers/schedules.ts 每十分鐘補量一次，上傳時就先記）。 */
export type Ratios = Readonly<Record<string, number>>;
/** 第一張沿用舊的編號（分享過的網址才不會壞），其他的照檔名。 */
const idOf = (at: string, key: string, first: boolean): string => `${at}-${first ? "edm" : `p${key.split("/").at(-1)!.replace(/\..*$/, "")}`}`;
/** 每一張海報：編號、網址、寬高。at＝c-課程編號、s-系列編號。 */
export const posterPics = (at: string, art: Art, ratios: Ratios = {}): { id: string; key: string; pic: Pic }[] =>
  artKeys(art).map((key) => ({ id: idOf(at, key, key === art.edm), key, pic: { src: pubUrl(key, art.ver), ...(ratios[key] ? { ratio: ratios[key] } : {}) } }));

/**
 * 封面要輪播的那幾張：先是現在的橫式封面，再來每一張海報，最後是 more（沒有影片的課放活動照片）；
 * 海報不到兩張、也沒有 more 的不用播（回 undefined，照原本放一張封面）。
 * base＝這一本相簿的網址，放大以後分享、下載用的是相簿裡的那一張。
 */
export function artReel(at: string, base: string, title: string, art: Art, cover: Pic | null, ratios: Ratios, show: ReelShow, more: readonly AlbumShot[] = []): ArtReel | undefined {
  const posters = posterPics(at, art, ratios);
  if (posters.length < 2 && !more.length) return undefined;
  const shot = (id: string, pic: Pic, path: string): AlbumShot => ({ id, path, pic, video: null, seconds: 0, title, on: null, at: "" });
  return {
    shots: [
      ...(cover ? [{ ...shot(`${at}-cover`, cover, ""), tag: "" }] : []),
      ...posters.map((p) => ({ ...shot(p.id, { ...p.pic, ratio: p.pic.ratio ?? TALL }, `${base}/${p.id}`), tag: "", poster: true as const })),
      ...more.map((x) => ({ ...x, tag: "" })),
    ],
    show,
  };
}
