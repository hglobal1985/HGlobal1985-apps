/** 全部中心的地址、課表、照片：一起讀進記憶體（幾百列），照版本號 centers 更新；改過要 bump("centers")。 */
import { type CenterAlbum, type CenterCard, type MonthPic, type Parking, type PhotoScope, type Pic, type Poster, type ReelShow, type Unit, artKeys, centerTitle, cleanParking, cleanReel, isListed, norm, twDay } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { many, parse, st } from "../../kernel/db.ts";
import { unitsList } from "../../kernel/org.ts";
import { COURSE_ART, posterPics } from "../albums/art.ts";
import { PHOTOS, type PhotoRow, photoOf, sortPhotos } from "../albums/photos.ts";
import { newestFirst } from "../albums/order.ts";
import type { CourseGate } from "../catalog/access.ts";
import { centerPath, pubUrl } from "../catalog/index.ts";
import type { Catalog, Course, Lesson } from "../catalog/types.ts";

export type CenterInfo = { shown: string; address: string; mapUrl: string; parking: Parking[]; listId: string | null };
type Month = { ym: string; key: string; ver: number; shape: number; at: string; by: string };
export type CenterBook = {
  info: Record<string, CenterInfo>;
  /** 每個中心自己改的封面設定；沒改過的沒有。 */
  reels: Record<string, Partial<ReelShow>>;
  lists: { id: string; name: string; spots: Parking[] }[];
  /** 新的月份在前。 */
  months: Record<string, Month[]>;
  /** 相簿裡所有人都看得到、沒有設「中心封面不顯示」的照片：輪播、找課的小圖、分享出去的預覽圖只用這些。 */
  covers: Record<string, PhotoRow[]>;
  /** 相簿裡全部的照片，要給人看以前先照 scope 挑。 */
  shots: Record<string, PhotoRow[]>;
  albums: Record<string, CenterAlbum[]>;
  posters: Record<string, PhotoRow[]>;
  /** 課程海報上的字：圖 → 字（搜尋用）。 */
  texts: Record<string, string>;
  /** 系列、課程的海報：圖 → 寬÷高（還沒量的沒有）。 */
  shapes: Record<string, number>;
};
const NONE: CenterInfo = { shown: "", address: "", mapUrl: "", parking: [], listId: null };

export const bookOf = (b: Base): Promise<CenterBook> =>
  b.snapshot<CenterBook>("centers4", ["centers"], async () => {
    const [info, lists, months, pics, texts, shapes, albums] = await many<[Record<string, string>, Record<string, string>, { unit_id: string; ym: string; pic_key: string; ver: number; shape: number; at: string; by_id: string }, PhotoRow, { image: string; text: string }, { image: string; shape: number }, { id: string; unit_id: string; title: string; scope: PhotoScope; use: string; cover_id: string | null; off_cover: number }]>(
      b.db,
      st(b.db, "SELECT unit_id, shown_name, address, map_url, parking_json, parking_list_id, reel_json FROM center_info"),
      st(b.db, "SELECT id, name, spots_json FROM parking_lists ORDER BY pos, name"),
      st(b.db, "SELECT unit_id, ym, pic_key, ver, shape, at, by_id FROM center_schedules ORDER BY unit_id, ym DESC"),
      st(b.db, `${PHOTOS} WHERE p.kind = 'center'`),
      st(b.db, `SELECT t.image, t.text FROM (${COURSE_ART}) a JOIN image_texts t ON t.image = a.image WHERE t.text <> ''`),
      st(b.db, "SELECT image, shape FROM art_shapes WHERE shape > 0"),
      st(b.db, "SELECT id, unit_id, title, scope, use, cover_id, off_cover FROM center_albums ORDER BY unit_id, pos, created_at"),
    );
    const group = <T, R>(list: T[], key: (x: T) => string, to: (x: T) => R): Record<string, R[]> => {
      const out: Record<string, R[]> = {};
      for (const x of list) (out[key(x)] ??= []).push(to(x));
      return out;
    };
    const photos = sortPhotos(pics);
    return {
      info: Object.fromEntries(info.map((r) => [r.unit_id!, { shown: r.shown_name!, address: r.address!, mapUrl: r.map_url!, parking: cleanParking(parse(r.parking_json, [])), listId: r.parking_list_id ?? null }])),
      reels: Object.fromEntries(info.flatMap((r) => (r.reel_json && r.reel_json !== "{}" ? [[r.unit_id!, cleanReel(parse(r.reel_json, {}))]] : []))),
      lists: lists.map((r) => ({ id: r.id!, name: r.name!, spots: cleanParking(parse(r.spots_json, [])) })),
      months: group(months, (r) => r.unit_id, (r) => ({ ym: r.ym, key: r.pic_key, ver: r.ver, shape: r.shape, at: r.at, by: r.by_id })),
      shots: group(photos.filter((p) => p.use === "cover"), (r) => r.target_id, (r) => r),
      albums: group(albums, (r) => r.unit_id, ({ id, title, scope, use, cover_id, off_cover }): CenterAlbum => ({ id, title, scope, ...(use === "edm" ? { use } : {}), ...(cover_id ? { cover: cover_id } : {}), ...(off_cover ? { off: true } : {}) })),
      covers: group(photos.filter((p) => p.use === "cover" && p.scope === "all" && !p.off_cover), (r) => r.target_id, (r) => r),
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

/** 這一筆教材是哪一天的：自己的日期，沒有就用課程的。 */
export const dayOf = (l: Lesson): string => l.on ?? l.course.starts ?? l.course.createdAt.slice(0, 10);
/** 算不算「重播」：有影片、聲音，或寫了片長。 */
export const isReplay = (l: Lesson): boolean => !l.asFile && (!!l.media || l.minutes > 0);

/**
 * 中心自己傳的海報沒有綁課程：同一天、這個中心主辦的重播裡，課名、區塊名或分享人有寫在海報上，才算是這一場。
 * 只看日期會配錯（同一天常有別的活動），所以兩個都要對上。
 */
function replayByWords(p: Pick<Poster, "on" | "text">, sameDay: ReadonlyMap<string, Lesson[]>): Poster["replay"] {
  const list = p.on ? sameDay.get(p.on) : undefined;
  if (!list) return null;
  const text = norm(p.text).replace(/\s+/g, "");
  const has = (w: string): boolean => {
    const x = norm(w).replace(/\s+/g, "");
    return x.length >= 2 && text.includes(x);
  };
  const hit = list.find((l) => has(l.course.title) || (!!l.block && has(l.block.title)) || l.people.some((s) => has(s.person.name)));
  return hit ? { path: hit.course.path, title: hit.course.title } : null;
}

/** 這門課他看得到的重播（還沒到那一天的不算，預告片不是重播）。 */
export const replaysOf = (g: CourseGate, x: Course, today: string): Lesson[] => x.lessons.filter((l) => isReplay(l) && dayOf(l) <= today && g.lesson(l).see);

/**
 * 活動海報：自己傳的（own＝他看得到的那幾張）和這個中心主辦的課的海報，照日期新到舊；自己拖過順序的那一本照拖的。已經有重播的另外標出來。
 * 配重播看圖上寫的活動日期，不看拍攝、上傳那一天。
 */
export function postersOf(book: CenterBook, cat: Catalog, g: CourseGate, u: Unit, today: string, rows: readonly PhotoRow[]): Poster[] {
  const hosted = g.visible(coursesOf(cat, u));
  const replays = new Map(hosted.map((x) => [x.id, replaysOf(g, x, today)]));
  const sameDay = new Map<string, Lesson[]>();
  for (const l of [...replays.values()].flat()) sameDay.set(dayOf(l), [...(sameDay.get(dayOf(l)) ?? []), l]);
  const hand = new Map(rows.map((r) => [r.id, r.by_hand ? r.pos : null]));
  const own: Poster[] = rows.map((r) => {
    const p: Poster = { ...photoOf(r), course: null };
    const replay = replayByWords({ on: r.day ?? r.happened_on, text: r.text ?? "" }, sameDay);
    return replay ? { ...p, replay } : p;
  });
  const theirs: Poster[] = hosted
    .filter(isListed)
    .flatMap((x) => posterPics(`c-${x.id}`, x.art).map(({ id, key, pic }) => ({
      id, pic: key === x.art.edm ? { ...pic, y: x.art.viewY } : pic, on: x.starts, text: [x.title, book.texts[key]].filter(Boolean).join("\n"), at: x.createdAt, course: { id: x.id, title: x.title, path: x.path },
      ...(replays.get(x.id)?.length ? { replay: { path: x.path, title: x.title } } : {}),
    })));
  return newestFirst([...own, ...theirs], { day: (p) => p.on ?? twDay(Date.parse(p.at) || 0), at: (p) => p.at, place: (p) => (p.course ? "course" : `/${p.album ?? ""}`), hand: (p) => hand.get(p.id) ?? null });
}

/** 大家都看得到的海報（短影音的活動卡用）。 */
export const openPosters = (book: CenterBook, cat: Catalog, g: CourseGate, u: Unit): Poster[] => postersOf(book, cat, g, u, "", (book.posters[u.id] ?? []).filter((p) => p.scope === "all"));
/** 真的是活動那一天的日期；只知道拍攝、上傳那一天的不算。 */
export const eventOn = (p: Poster): string | null => (p.course || p.dayBy === "set" || p.dayBy === "read" ? p.on : null);

/** 在用的中心（總部也在），照會員中心的順序。 */
export const centersList = async (b: Base): Promise<Unit[]> => (await unitsList(b)).filter((u) => u.active && (u.kind === "center" || u.kind === "hq")).sort((a, b) => a.pos - b.pos);
export function centerCard(book: CenterBook, cat: Catalog, g: CourseGate, u: Unit): CenterCard {
  const list = g.visible(coursesOf(cat, u));
  const posters = (book.posters[u.id] ?? []).filter((p) => p.scope === "all").length + list.filter(isListed).reduce((n, x) => n + artKeys(x.art).length, 0);
  return { id: u.id, name: nameOf(book, u), path: centerPath(cat, u.id), covers: coverPics(book, u.id), n: { schedules: book.months[u.id]?.length ?? 0, posters, lessons: list.reduce((n, x) => n + x.learn.length, 0) }, hq: u.kind === "hq" };
}
