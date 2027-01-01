/** 相簿的內容：從目錄、中心、照片整理出來，不另外存一份；換了封面、傳了海報，相簿自己就跟著變。 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { rows } from "../../kernel/db.ts";
import { fullName } from "../../kernel/unit-names.ts";
import { ALBUM_GROUPS, type AlbumFolder, type AlbumGroup, type AlbumGroupKey, type AlbumShot, type AlbumSort, type Pic, type ReelShot, type ReelShow, type Unit, type Viewer, albumSlug, artKeys, gateCenterFile, isListed, twDay } from "../../shared.ts";
import { type Art, type Block, type Catalog, type Course, type CourseGate, type Person, centerPath, pubUrl, seriesPath } from "../catalog/index.ts";
import { type CenterBook, bookOf, centersList, coursesOf, monthPic, nameOf, postersOf, replaysOf } from "../centers/data.ts";
import type { Reach } from "../catalog/access.ts";
import { canAddPhoto } from "../centers/may.ts";
import { type Ratios, TALL, posterPics } from "./art.ts";
import { PHOTOS, type PhotoRow, photoOf, sortPhotos } from "./photos.ts";

/** 一張照片；row＝表 photos 的那一列（課表、封面沒有）。 */
export type Shot = Omit<AlbumShot, "path" | "title"> & { note: string; /** 它自己叫什麼（在哪一本相簿、照片的名稱）；沒有就是空的。 */ name?: string; text: string; row: PhotoRow | null; /** 中心的照片設了只給誰看；沒有＝所有人。 */ scope?: PhotoRow["scope"] };
export type Folder = { group: AlbumGroupKey; key: string; slug: string; /** 舊網址可能用過的名字。 */ also: string[]; title: string; sub: string; from: { title: string; path: string } | null; course: Course | null; block: Block | null; /** 系列、人物：裡面至少有一門課、一堂分享是他看得到的才列出來。 */ sees?: (g: CourseGate) => boolean; shots: Shot[] };

const plain = (id: string, pic: Pic | null, at: string, note = "", on: string | null = null): Shot[] => (pic ? [{ id, pic, video: null, seconds: 0, on, at, note, text: "", row: null }] : []);
const ofRow = (r: PhotoRow, album = ""): Shot => {
  const p = photoOf(r);
  return { id: r.id, pic: p.pic, video: p.video ?? null, seconds: p.seconds ?? 0, on: p.on, at: p.at, note: [album, r.title].filter(Boolean).join("・"), name: album || r.title, text: p.text, row: r, ...(r.scope !== "all" ? { scope: r.scope } : {}) };
};
/** 這幾張照片裡他看得到的；staff＝能在這個中心傳照片的人，全部看得到。 */
export const shotsFor = <T extends { scope?: PhotoRow["scope"] }>(list: readonly T[] | undefined, v: Viewer | null, staff: boolean): T[] => (list ?? []).filter((x) => gateCenterFile(v, x.scope ?? "all", staff).open);
/** 中心的相簿：只留他看得到的那幾張；一張都沒有就不列。別種相簿照原樣。 */
const openFor = (f: Folder, v: Viewer | null, reach: Reach | null): Folder[] => {
  if ((f.group !== "cover" && f.group !== "edm") || !f.shots.some((s) => s.scope)) return [f];
  const shots = shotsFor(f.shots, v, !!reach && canAddPhoto(reach, f.key));
  return shots.length ? [{ ...f, shots }] : [];
};
/** 有海報就放每一張海報；橫式封面多半是從同一張裁出來的，兩張都放會一直重複。 */
const ofArt = (id: string, art: Art, ratios: Ratios, at: string, on: string | null): Shot[] =>
  art.edm || art.posters.length ? posterPics(id, art, ratios).flatMap((p) => plain(p.id, p.pic, at, "海報", on)) : art.cover ? plain(`${id}-cover`, { src: pubUrl(art.cover, art.ver) }, at, "封面", on) : [];
const monthName = (ym: string): string => `${ym.slice(0, 4)}年${Number(ym.slice(5))}月`;

/** 課程區塊的照片；改了要 bump("centers")。 */
export const blockRows = (b: Base): Promise<PhotoRow[]> => b.snapshot("block-photos", ["centers"], async () => sortPhotos(await rows<PhotoRow>(b.db, `${PHOTOS} WHERE p.kind = 'block'`)));

type Kept = { cat: Catalog; book: CenterBook; blocks: PhotoRow[]; list: Folder[] };
/** 全部的資料夾（還沒照身分過濾）；目錄、中心、照片都沒變就用上次算好的。 */
export async function foldersOf(b: Base): Promise<Folder[]> {
  const [cat, book, units, blocks] = await Promise.all([b.catalog(), bookOf(b), centersList(b), blockRows(b)]);
  const had = b.mem.note<Kept>("albums");
  if (had && had.cat === cat && had.book === book && had.blocks === blocks) return had.list;
  const list: Folder[] = [];
  const add = (f: Omit<Folder, "slug" | "also" | "sub" | "course" | "block"> & Partial<Folder>) => void (f.shots.length && list.push({ sub: "", also: [], course: null, block: null, ...f, slug: f.slug ?? albumSlug(f.title) }));
  for (const u of units) {
    const name = nameOf(book, u);
    // 舊網站的資料夾用會員中心登記的全名（「示範中心 288」）。
    const base = { key: u.id, title: name, slug: albumSlug(fullName(u)), also: [albumSlug(name), u.id], from: { title: name, path: centerPath(cat, u.id) } };
    const named = new Map((book.albums[u.id] ?? []).map((a) => [a.id, a.title]));
    add({ ...base, group: "edm", shots: (book.posters[u.id] ?? []).map((r) => ofRow(r, named.get(r.album_id ?? ""))) });
    add({ ...base, group: "schedule", shots: (book.months[u.id] ?? []).flatMap((m) => plain(`m-${u.id}-${m.ym}`, monthPic(m).pic, m.at, `${monthName(m.ym)}課表`, `${m.ym}-01`)) });
    add({ ...base, group: "cover", shots: (book.shots[u.id] ?? []).map((r) => ofRow(r, named.get(r.album_id ?? ""))) });
  }
  for (const s of cat.series.values()) add({ group: "series", key: s.id, title: s.title || s.name, slug: albumSlug(s.name), also: [albumSlug(s.title || s.name), s.id], from: { title: s.title || s.name, path: seriesPath(s) }, shots: ofArt(`s-${s.id}`, s.art, book.shapes, s.courses[0]?.createdAt ?? "", null), sees: (g) => s.courses.some((x) => isListed(x) && g.course(x).see) });
  for (const x of cat.list) if (isListed(x)) add({ group: "course", key: x.id, title: x.title, also: [x.id], sub: x.hosts.map((h) => h.name).join("、"), from: { title: x.title, path: x.path }, course: x, shots: ofArt(`c-${x.id}`, x.art, book.shapes, x.createdAt, x.starts) });
  const byBlock = new Map<string, PhotoRow[]>();
  for (const p of blocks) byBlock.set(p.target_id, [...(byBlock.get(p.target_id) ?? []), p]);
  for (const [id, photos] of byBlock) {
    const k = cat.blocks.get(id);
    if (k && isListed(k.course)) add({ group: "block", key: id, title: k.title, also: [id], sub: k.course.title, from: { title: k.course.title, path: `${k.course.path}?block=${id}` }, course: k.course, block: k, shots: photos.map((r) => ofRow(r)) });
  }
  // 還沒分享過的人，照片不會說出任何一堂課。
  const heard = (p: Person) => (g: CourseGate) => !p.lessons.length || p.lessons.some((l) => isListed(l.course) && g.fits(l.course) && g.lesson(l).see);
  for (const p of cat.people.values()) add({ group: "person", sees: heard(p), key: p.id, title: p.name, also: [p.id], from: { title: p.name, path: p.code ? `/${p.code}` : `/person/${p.id}` }, shots: p.photos.flatMap((x) => plain(`p-${x.id}`, { src: pubUrl(x.key, x.ver) }, "")) });
  // 同一類裡網址名稱一樣的，後面的加 -2、-3（順序固定，每次算出來都一樣）。
  const used = new Set<string>();
  for (const f of [...list].sort((a, b) => a.key.localeCompare(b.key))) {
    const first = f.slug || f.key;
    let slug = first;
    for (let n = 2; used.has(`${f.group}/${slug.toLowerCase()}`); n++) slug = `${first}-${n}`;
    used.add(`${f.group}/${slug.toLowerCase()}`);
    f.slug = slug;
  }
  b.mem.keep("albums", { cat, book, blocks, list } satisfies Kept, 3600_000);
  return list;
}
/** 這個人看得到的：課程、系列照課程的規定；課程相簿要打得開那一門課。 */
export function canSee(g: CourseGate, f: Folder): boolean {
  if (f.block) return g.block(f.block).open;
  return f.sees ? f.sees(g) : !f.course || g.fits(f.course);
}
export async function myFolders(c: Ctx): Promise<Folder[]> {
  const [list, g, set, reach] = await Promise.all([foldersOf(c), c.gate(), c.settings("album"), c.reach()]);
  const hidden = new Set(set.groups.filter((x) => x.hidden).map((x) => x.key));
  return list.filter((f) => !hidden.has(f.group) && canSee(g, f)).flatMap((f) => openFor(f, c.viewer, reach));
}
/** 沒登入的人看得到的那幾本（分享出去的預覽卡）。 */
export const publicFolders = async (b: Base): Promise<Folder[]> => (await foldersOf(b)).filter((f) => !f.block).flatMap((f) => openFor(f, null, null));

export const folderPath = (f: Folder): string => `/album/${f.group}/${encodeURIComponent(f.slug)}`;
const newest = (list: readonly (string | null)[]): string => list.reduce<string>((a, x) => (x && x > a ? x : a), "");
/** 預設：新的活動在前，沒有日期的放後面；同一天的照上傳時間。 */
export function sorted<T extends Pick<Shot, "on" | "at">>(list: readonly T[], by: AlbumSort = "on"): T[] {
  if (by === "set") return [...list];
  const [old, day] = [by.endsWith("-old") ? -1 : 1, by.startsWith("on")];
  const late = (a: T, b: T) => b.at.localeCompare(a.at) * old;
  return [...list].sort((a, b) => (day ? Number(!a.on) - Number(!b.on) || (b.on ?? "").localeCompare(a.on ?? "") * old : 0) || late(a, b));
}
export const shotOf = (f: Folder, s: Shot): AlbumShot => ({ id: s.id, path: `${folderPath(f)}/${s.id}`, pic: s.pic, video: s.video, seconds: s.seconds, title: [f.title, s.note].filter(Boolean).join("・"), on: s.on, at: s.at });
export const folderOf = (f: Folder): AlbumFolder => ({ path: folderPath(f), title: f.title, sub: f.sub, count: f.shots.length, pics: sorted(f.shots).slice(0, 4).map((s) => s.pic), on: newest(f.shots.map((s) => s.on)) || null, at: newest(f.shots.map((s) => s.at)), from: f.from });
export async function groupsOf(c: Ctx, mine: readonly Folder[]): Promise<AlbumGroup[]> {
  return (await c.settings("album")).groups.flatMap((s) => {
    const list = mine.filter((f) => f.group === s.key);
    return list.length && !s.hidden ? [{ key: s.key, title: s.title, path: `/album/${s.key}`, folders: list.length, photos: list.reduce((n, f) => n + f.shots.length, 0), pics: list.slice(0, 4).map((f) => sorted(f.shots)[0]!.pic) }] : [];
  });
}
/** 封面一次最多給幾張：再多手機也看不完，每隔十分鐘換一批，照片很多的中心每一張都輪得到。 */
const REEL = 240;
/** 同一批裡面每一張固定一個亂數：十分鐘內重讀的是同一批，不會看到一半整組換掉。 */
function dice(id: string, turn: number): number {
  let n = turn | 0;
  for (const ch of id) n = Math.imul(n ^ ch.charCodeAt(0), 16_777_619);
  return (n ^ (n >>> 13)) >>> 0;
}
/**
 * 中心頁最上面輪播的（杜杜龍 2027-01-01）：這個中心每一本相簿的照片和海報、它主辦的課的活動照片和海報全部混在一起，只留他打得開的。
 * 設了「中心封面不顯示」的、短片、課表不放；「指定必播」的一定在裡面。順序由畫面打散。
 */
export async function centerReel(c: Ctx, u: Unit, show: ReelShow): Promise<ReelShot[]> {
  const [cat, folders, g] = await Promise.all([c.catalog(), foldersOf(c), c.gate()]);
  const hosted = show.course ? new Set(coursesOf(cat, u)) : new Set<Course>();
  const wants = (f: Folder): boolean => {
    return f.group === "cover" || f.group === "edm" ? f.key === u.id : (f.group === "block" || (f.group === "course" && !!f.course && artKeys(f.course.art).length > 0)) && !!f.course && hosted.has(f.course) && canSee(g, f);
  };
  const all = folders
    .filter(wants)
    .flatMap((f) => openFor(f, c.viewer, null))
    .flatMap((f) =>
      f.shots
        // 指定必播的不管「放什麼」選哪一種，一定放。
        .filter((s) => !s.video && !s.row?.off_cover && (s.row?.must_cover || show.from === "both" || (f.group === "edm" || f.group === "course") === (show.from === "edm")))
        .map((s): ReelShot => {
          const poster = f.group === "course" || f.group === "edm";
          const ratio = s.pic.ratio ?? (poster ? TALL : undefined);
          return { ...shotOf(f, s), pic: ratio ? { ...s.pic, ratio } : s.pic, tag: s.name || (f.course ? f.title || f.course.title : ""), ...(poster ? { poster: true as const } : {}), ...(s.row?.must_cover ? { must: true as const } : {}) };
        }),
    );
  if (all.length <= REEL) return all;
  const turn = Math.floor(c.ms / 600_000);
  return all.map((x) => [x.must ? -1 : dice(x.id, turn), x] as const).sort((a, b) => a[0] - b[0]).slice(0, REEL).map(([, x]) => x);
}
/** 要給人看的這幾張：海報的那一場有重播就標上去，和中心的 EDM 同一個算法。 */
export async function shotsOut(c: Ctx, list: readonly { f: Folder; s: Shot }[]): Promise<AlbumShot[]> {
  const out = list.map(({ f, s }) => shotOf(f, s));
  if (!list.some(({ f }) => f.group === "edm" || f.group === "course")) return out;
  const [cat, book, g, units] = await Promise.all([c.catalog(), bookOf(c), c.gate(), centersList(c)]);
  const today = twDay(c.ms);
  const to = new Map<string, string>();
  for (const u of units) {
    const mine = list.flatMap(({ f, s }) => (f.group === "edm" && f.key === u.id && s.row ? [s.row] : []));
    if (mine.length) for (const p of postersOf(book, cat, g, u, today, mine)) if (p.replay) to.set(p.id, p.replay.path);
  }
  for (const { f, s } of list) if (f.group === "course" && f.course && replaysOf(g, f.course, today).length) to.set(s.id, f.course.path);
  return out.map((x) => (to.has(x.id) ? { ...x, replay: to.get(x.id)! } : x));
}
/** 照片編號 → 它在哪個資料夾。 */
export function findShot(list: readonly Folder[], id: string): { f: Folder; s: Shot } | null {
  for (const f of list) {
    const s = f.shots.find((x) => x.id === id);
    if (s) return { f, s };
  }
  return null;
}
/** 網址 edm/示範中心/照片編號 → 哪個資料夾、哪一張。舊網址用過的名字也認得。 */
export function resolve(list: readonly Folder[], path: string): { group: AlbumGroupKey; f: Folder | null; s: Shot | null } | null {
  const [group, slug, id] = path.split("/").filter(Boolean);
  if (!group || !(group in ALBUM_GROUPS)) return null;
  const inside = list.filter((f) => f.group === group);
  if (!slug) return { group: group as AlbumGroupKey, f: null, s: null };
  const want = albumSlug(slug).toLowerCase();
  const f = inside.find((x) => x.slug.toLowerCase() === want) ?? inside.find((x) => x.also.some((a) => a.toLowerCase() === want)) ?? null;
  // 資料夾改過名字，照片編號還在就找得到。
  const hit = id ? findShot(f ? [f] : inside, id) : null;
  return f || hit ? { group: group as AlbumGroupKey, f: hit?.f ?? f, s: hit?.s ?? null } : null;
}
