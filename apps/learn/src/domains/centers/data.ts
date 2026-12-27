/** 全部中心的地址、課表、照片：一起讀進記憶體（幾百列），照版本號 centers 更新；改過要 bump("centers")。 */
import { type CenterCard, type MonthPic, type Parking, type Pic, type Poster, type Unit, centerTitle, cleanParking, isListed } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { many, parse, st } from "../../kernel/db.ts";
import { unitsList } from "../../kernel/org.ts";
import { PHOTOS, type PhotoRow, photoOf } from "../albums/photos.ts";
import type { CourseGate } from "../catalog/access.ts";
import { centerPath, pubUrl } from "../catalog/index.ts";
import type { Catalog, Course } from "../catalog/types.ts";

export type CenterInfo = { shown: string; address: string; mapUrl: string; parking: Parking[]; listId: string | null };
type Month = { ym: string; key: string; ver: number; shape: number; at: string; by: string };
export type CenterBook = {
  info: Record<string, CenterInfo>;
  lists: { id: string; name: string; spots: Parking[] }[];
  /** 新的月份在前。 */
  months: Record<string, Month[]>;
  covers: Record<string, PhotoRow[]>;
  posters: Record<string, PhotoRow[]>;
  /** 課程海報上的字：圖 → 字（搜尋用）。 */
  texts: Record<string, string>;
  /** 系列、課程的海報：圖 → 寬÷高（還沒量的沒有）。 */
  shapes: Record<string, number>;
};
const NONE: CenterInfo = { shown: "", address: "", mapUrl: "", parking: [], listId: null };

export const bookOf = (b: Base): Promise<CenterBook> =>
  b.snapshot<CenterBook>("centers", ["centers"], async () => {
    const [info, lists, months, photos, texts, shapes] = await many<[Record<string, string>, Record<string, string>, { unit_id: string; ym: string; pic_key: string; ver: number; shape: number; at: string; by_id: string }, PhotoRow, { image: string; text: string }, { image: string; shape: number }]>(
      b.db,
      st(b.db, "SELECT unit_id, shown_name, address, map_url, parking_json, parking_list_id FROM center_info"),
      st(b.db, "SELECT id, name, spots_json FROM parking_lists ORDER BY pos, name"),
      st(b.db, "SELECT unit_id, ym, pic_key, ver, shape, at, by_id FROM center_schedules ORDER BY unit_id, ym DESC"),
      st(b.db, `${PHOTOS} WHERE p.kind = 'center' ORDER BY p.target_id, p.use, p.pos, p.created_at`),
      st(b.db, "SELECT t.image, t.text FROM courses c JOIN image_texts t ON t.image = c.edm_key WHERE c.edm_key IS NOT NULL AND t.text <> ''"),
      st(b.db, "SELECT image, shape FROM art_shapes WHERE shape > 0"),
    );
    const group = <T, R>(list: T[], key: (x: T) => string, to: (x: T) => R): Record<string, R[]> => {
      const out: Record<string, R[]> = {};
      for (const x of list) (out[key(x)] ??= []).push(to(x));
      return out;
    };
    return {
      info: Object.fromEntries(info.map((r) => [r.unit_id!, { shown: r.shown_name!, address: r.address!, mapUrl: r.map_url!, parking: cleanParking(parse(r.parking_json, [])), listId: r.parking_list_id ?? null }])),
      lists: lists.map((r) => ({ id: r.id!, name: r.name!, spots: cleanParking(parse(r.spots_json, [])) })),
      months: group(months, (r) => r.unit_id, (r) => ({ ym: r.ym, key: r.pic_key, ver: r.ver, shape: r.shape, at: r.at, by: r.by_id })),
      covers: group(photos.filter((p) => p.use === "cover"), (r) => r.target_id, (r) => r),
      posters: group(photos.filter((p) => p.use === "edm"), (r) => r.target_id, (r) => r),
      texts: Object.fromEntries(texts.map((r) => [r.image, r.text])),
      shapes: Object.fromEntries(shapes.map((r) => [r.image, r.shape])),
    };
  });
export const infoOf = (book: CenterBook, unit: string): CenterInfo => book.info[unit] ?? NONE;
/** 中心頁、中心卡、預覽卡上的名字：總部另外取的優先；其他地方一律照會員中心的。 */
export const nameOf = (book: CenterBook, u: Pick<Unit, "id" | "name">): string => infoOf(book, u.id).shown || centerTitle(u.name);

/** 這個中心主辦的課；寰宇總部連「指導單位是總部」的也算。 */
export const coursesOf = (cat: Catalog, u: Unit): Course[] => cat.list.filter((x) => x.hosts.some((h) => h.unit === u.id) || (u.kind === "hq" && x.guidanceUnit === u.id));
export const monthPic = (m: Month): MonthPic => ({ ym: m.ym, pic: { src: pubUrl(m.key, m.ver), ...(m.shape > 0 ? { ratio: m.shape } : {}) } });
export const coverPics = (book: CenterBook, unit: string): Pic[] => (book.covers[unit] ?? []).map((r) => photoOf(r).pic);

/** 活動海報：自己上傳還沒有日期的放最前面（剛傳的在前），接著是沒有日期的課程海報，最後照活動日期新到舊。 */
export function postersOf(book: CenterBook, cat: Catalog, g: CourseGate, u: Unit): Poster[] {
  const own: Poster[] = (book.posters[u.id] ?? []).map((r) => ({ ...photoOf(r), course: null }));
  const theirs: Poster[] = g
    .visible(coursesOf(cat, u).filter((x) => x.art.edm && isListed(x)))
    .map((x) => ({ id: `c-${x.id}-edm`, pic: { src: pubUrl(x.art.edm!, x.art.ver), y: x.art.viewY }, on: x.starts, text: [x.title, book.texts[x.art.edm!]].filter(Boolean).join("\n"), at: x.createdAt, course: { id: x.id, title: x.title, path: x.path } }));
  const rank = (p: Poster) => (p.on ? 2 : p.course ? 1 : 0);
  return [...own, ...theirs].sort((a, b) => rank(a) - rank(b) || (b.on ?? "").localeCompare(a.on ?? "") || b.at.localeCompare(a.at));
}

/** 在用的中心（總部也在），照會員中心的順序。 */
export const centersList = async (b: Base): Promise<Unit[]> => (await unitsList(b)).filter((u) => u.active && (u.kind === "center" || u.kind === "hq")).sort((a, b) => a.pos - b.pos);
export function centerCard(book: CenterBook, cat: Catalog, g: CourseGate, u: Unit): CenterCard {
  const list = g.visible(coursesOf(cat, u));
  const posters = (book.posters[u.id]?.length ?? 0) + list.filter((x) => x.art.edm && isListed(x)).length;
  return { id: u.id, name: nameOf(book, u), path: centerPath(cat, u.id), covers: coverPics(book, u.id), n: { schedules: book.months[u.id]?.length ?? 0, posters, lessons: list.reduce((n, x) => n + x.learn.length, 0) }, hq: u.kind === "hq" };
}
