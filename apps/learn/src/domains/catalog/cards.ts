/** 把目錄裡的課程、教材變成前台要的卡片和列（packages/shared/src/content.ts）。全站的清單都用這兩支，不要另外組。 */
import { centerBelong, centersIn, type CourseCard, type GateResult, type LessonRow, type Pic, type Who } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import type { CourseGate } from "./access.ts";
import type { Art, Brand, Catalog, Course, Lesson, Series, Speaker } from "./types.ts";
import { seriesOf } from "./where.ts";

/** 公開圖片的網址；ver 一換網址就換，所以可以放心快取一年。 */
export const pubUrl = (key: string, ver = 0): string => `/api/v2/media/pub?k=${encodeURIComponent(key)}&v=${ver}`;
const pic = (key: string | null, ver: number, more: Partial<Pic> = {}): Pic | null => (key ? { src: pubUrl(key, ver), ...more } : null);

/** 系列、品牌、中心自己的網址：全站要連過去都用這幾支（課程是 course.path）。 */
export const seriesPath = (s: Pick<Series, "slug" | "name">): string => (s.slug ? `/${s.slug}` : `/series/${encodeURIComponent(s.name)}`);
/** 品牌的標誌，後面的底色一起帶著（有的標誌是白字，要深色底才看得到）。 */
export const logoOf = (b: Pick<Brand, "logo" | "ver" | "bgColor" | "bgDark"> | undefined): Pic | null => (b ? pic(b.logo, b.ver, { logo: { color: b.bgColor, dark: b.bgDark } }) : null);
/** 課程的封面：自己的 → 系列的 → 只有一個品牌時用品牌的標誌。 */
export const courseCover = (x: Pick<Course, "art" | "series" | "brands">): Pic | null => coverOf(x.art, x.series?.art ?? null) ?? (x.brands.length === 1 ? logoOf(x.brands[0]) : null);
export const brandPath = (b: Pick<Brand, "id">): string => `/brand/${b.id}`;
export const centerPath = (cat: Catalog, id: string): string => `/${cat.slugOf.get(`center:${id}`) ?? `center/${id}`}`;

/** 橫式封面：自己的封面 > 系列的封面 > 自己的直式 EDM 取一塊 > 系列的 EDM；都沒有＝null（畫面用文字封面）。 */
export function coverOf(a: Art, series: Art | null = null): Pic | null {
  // 封面圖存進來時已經裁好了；rect 是「海報上的哪一塊」，只有海報、沒有封面圖時才用得到。
  const cover = (x: Art | null) => x && pic(x.cover, x.ver);
  const edm = (x: Art | null) => x && pic(x.edm, x.ver, { y: x.viewY, ...(x.rect ? { rect: x.rect } : {}) });
  return cover(a) ?? cover(series) ?? edm(a) ?? edm(series);
}
/** 上台的人：名字、上台當時的獎銜名稱。 */
export const whoOf = (g: Ranks, p: Speaker): Who => ({ id: p.person.id, name: p.person.name, rank: g.rankName(p.rank), title: p.title, role: p.role });
/** 只要能把獎銜代碼換成名稱就好（CourseGate 就可以；只畫預覽卡時不用整個 gate）。 */
export type Ranks = { rankName(code: string): string };
/** 同上，當時沒有記獎銜的補上他現在的：課程頁、分享文字、預覽卡用（一次查一整批）。名冊剛好沒回答就先不寫。 */
export async function whosOf(b: Base, g: Ranks, list: readonly Speaker[]): Promise<Who[]> {
  const need = [...new Set(list.flatMap((p) => (!p.rank && p.person.member ? [p.person.member] : [])))];
  const cards = need.length ? await b.roster.cards(need).catch(() => null) : null;
  return list.map((p) => ({ ...whoOf(g, p), ...(p.rank ? {} : { rank: (p.person.member && cards?.get(p.person.member)?.rankName) || "" }) }));
}

/** 報名後要等人審核：有原價、指定邀請制、打開了邀請碼的（有邀請碼的人例外，當下就開通）。只寫「費用待定」、還沒有原價的，報名當下就開通。 */
export const needsReview = (x: Pick<Course, "needsEnroll" | "price" | "inviteOnly" | "codeOn">): boolean => x.needsEnroll && (x.price > 0 || x.inviteOnly || x.codeOn);

/** 沒有系列、中心辦的：「教育中心・○○中心」，連到（第一個）中心的頁。 */
export function placeOf(cat: Catalog, x: Pick<Course, "series" | "hosts">): CourseCard["place"] {
  const [first] = seriesOf(x) ? [] : centersIn(x.hosts);
  return first ? { name: centerBelong(x.hosts), path: centerPath(cat, first.unit!) } : undefined;
}
export function courseCard(c: Ctx, g: CourseGate, x: Course, byLink = false): CourseCard {
  const series = seriesOf(x);
  const place = placeOf(g.cat, x);
  return {
    id: x.id, kind: x.kind, head: x.head, status: x.status, path: x.path, title: x.title,
    pic: courseCover(x), edm: pic(x.art.edm, x.art.ver), tint: x.tint,
    series: series && { id: series.id, name: series.name }, ...(place && { place }),
    brands: x.brands.map((b) => ({ id: b.id, name: b.name })), cats: x.cats, hosts: x.hosts,
    who: x.lead?.people[0] ? whoOf(g, x.lead.people[0]) : null,
    starts: x.starts, ends: x.ends, location: x.place, online: x.online,
    lessons: x.learn.length, minutes: x.minutes,
    // 手機 App 裡不出現金額（App 商店的規定，後台「開關和數字」可以改）；網站照舊顯示原價。
    price: g.noPrice ? null : x.price, priceTba: x.priceTba,
    needsEnroll: x.needsEnroll, needsReview: needsReview(x), inviteOnly: x.inviteOnly, ...(x.codeOn && { codeOn: true }), scope: x.scope,
    rank: x.minRank === "none" ? null : { code: x.minRank, name: g.shape(x).minRankName ?? x.minRank }, presidentOk: x.presidentOk,
    mine: g.enrolled.has(x.id) ? "ok" : g.pending.has(x.id) ? "pending" : null,
    gate: g.course(x, byLink),
    createdAt: x.createdAt, updatedAt: x.updatedAt,
  };
}

/** 教材自己的圖：自己上傳的封面 > 抓好的那一格 > YouTube 的縮圖 > 聲音檔用分享人最近的人物照；都沒有＝null（畫面用課程封面）。 */
export function lessonPic(l: Lesson): Pic | null {
  const ratio = l.media?.ratio ?? undefined;
  if (l.cover) return { src: pubUrl(l.cover, l.ver), ratio };
  if (l.still) return { src: pubUrl(l.still, l.ver), ratio };
  if (l.media?.type === "youtube") return { src: `https://i.ytimg.com/vi/${l.media.ref}/hqdefault.jpg`, ratio };
  if (l.media?.poster) return { src: l.media.poster, ratio };
  if (l.media?.type !== "audio") return null;
  // 最近放的那一張（目錄裡照時間排，最新的在最後）。
  const photo = l.people.find((p) => p.person.photos.length)?.person.photos.at(-1);
  return photo ? { src: pubUrl(photo.key, photo.ver) } : null;
}
/** 這一段播幾秒：有起訖就用起訖，沒有就用整支。 */
export const secondsOf = (l: Lesson): number => Math.max(0, (l.end ?? l.media?.seconds ?? 0) - (l.start ?? 0)) || l.minutes * 60;

/** on＝顯示在哪一門課的頁面上：連結區塊帶進來的教材，分享編號要用那一頁自己的。 */
export function lessonRow(g: CourseGate, l: Lesson, on: Course = l.course, gate: GateResult = g.lesson(l)): LessonRow {
  return {
    id: l.id, play: l.play, no: on.nos.get(l.id) ?? null, title: l.title,
    course: { id: l.course.id, title: l.course.title, path: l.course.path },
    block: l.block && { id: l.block.id, title: l.block.title },
    // 沒有自己的日期＝跟著課程的日期。
    on: l.on ?? l.course.starts,
    people: l.people.map((p) => whoOf(g, p)), pic: lessonPic(l), media: l.media?.type ?? null, seconds: secondsOf(l),
    marks: { lead: l.isLead, topic: l.isTopic, summary: l.isSummary, full: l.isFull, short: l.isShort },
    files: l.files.map((f) => {
      const [look, save] = [g.look(l.course, f), g.download(l.course, false, f)];
      return { id: f.id, name: f.name, kind: f.kind, type: f.type, size: f.size, ...(f.kind === "link" && f.url && gate.open && look.open ? { url: f.url } : {}), ...(look.open ? {} : { look }), ...(f.kind === "file" && !save.open ? { save } : {}) };
    }),
    gate,
  };
}
