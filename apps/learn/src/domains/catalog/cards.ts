/** 把目錄裡的課程、教材變成前台要的卡片和列（packages/shared/src/content.ts）。全站的清單都用這兩支，不要另外組。 */
import { type CourseCard, type GateResult, type LessonRow, type Pic, type Who } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import type { CourseGate } from "./access.ts";
import type { Art, Course, Lesson, Speaker } from "./types.ts";

/** 公開圖片的網址；ver 一換網址就換，所以可以放心快取一年。 */
export const pubUrl = (key: string, ver = 0): string => `/api/v2/media/pub?k=${encodeURIComponent(key)}&v=${ver}`;
const pic = (key: string | null, ver: number, more: Partial<Pic> = {}): Pic | null => (key ? { src: pubUrl(key, ver), ...more } : null);

/** 橫式封面：上傳的封面 > 直式 EDM 取一塊 > 系列的封面；都沒有＝null（畫面用文字封面）。 */
export function coverOf(a: Art, series?: Art | null): Pic | null {
  const own = pic(a.cover, a.ver, a.rect ? { rect: a.rect } : {}) ?? pic(a.edm, a.ver, { y: a.viewY });
  return own ?? (series ? coverOf(series) : null);
}
export const whoOf = (p: Speaker): Who => ({ id: p.person.id, name: p.person.name, rank: p.rank, title: p.title, role: p.role });

export function courseCard(c: Ctx, g: CourseGate, x: Course, byLink = false): CourseCard {
  return {
    id: x.id, kind: x.kind, head: x.head, status: x.status, path: x.path, title: x.title,
    pic: coverOf(x.art, x.series?.art), edm: pic(x.art.edm, x.art.ver), tint: x.tint,
    series: x.series && { id: x.series.id, name: x.series.name },
    brands: x.brands.map((b) => ({ id: b.id, name: b.name })), cats: x.cats, hosts: x.hosts,
    who: x.lead?.people[0] ? whoOf(x.lead.people[0]) : null,
    starts: x.starts, ends: x.ends, location: x.location, online: x.online,
    lessons: x.learn.length, minutes: x.minutes,
    // 手機 App 裡不出現金額（App 商店的規定）；網站照舊顯示原價。
    price: c.platform === "web" ? x.price : null, priceTba: x.priceTba,
    needsEnroll: x.needsEnroll, needsReview: x.needsEnroll && (x.paid || x.inviteOnly), inviteOnly: x.inviteOnly, scope: x.scope,
    rank: x.minRank === "none" ? null : { code: x.minRank, name: g.shape(x).minRankName ?? x.minRank }, presidentOk: x.presidentOk,
    mine: g.enrolled.has(x.id) ? "ok" : g.pending.has(x.id) ? "pending" : null,
    gate: g.course(x, byLink),
    createdAt: x.createdAt, updatedAt: x.updatedAt,
  };
}

/** 教材自己的圖：抓好的那一格 > YouTube 的縮圖 > 聲音檔用分享人的照片；都沒有＝null（畫面用課程封面）。 */
export function lessonPic(l: Lesson): Pic | null {
  const ratio = l.media?.ratio ?? undefined;
  if (l.still) return { src: pubUrl(l.still, l.ver), ratio };
  if (l.media?.type === "youtube") return { src: `https://i.ytimg.com/vi/${l.media.ref}/hqdefault.jpg`, ratio };
  if (l.media?.poster) return { src: l.media.poster, ratio };
  if (l.media?.type !== "audio") return null;
  const photo = l.people.find((p) => p.person.photos.length)?.person.photos[0];
  return photo ? { src: pubUrl(photo.key, photo.ver) } : null;
}
/** 這一段播幾秒：有起訖就用起訖，沒有就用整支。 */
export const secondsOf = (l: Lesson): number => Math.max(0, (l.end ?? l.media?.seconds ?? 0) - (l.start ?? 0)) || l.minutes * 60;

export function lessonRow(g: CourseGate, l: Lesson, gate: GateResult = g.lesson(l)): LessonRow {
  return {
    id: l.id, play: l.play, no: l.no, title: l.title,
    course: { id: l.course.id, title: l.course.title, path: l.course.path },
    block: l.block && { id: l.block.id, title: l.block.title },
    // 沒有自己的日期＝跟著課程的日期。
    on: l.on ?? l.course.starts,
    people: l.people.map(whoOf), pic: lessonPic(l), media: l.media?.type ?? null, seconds: secondsOf(l),
    marks: { lead: l.isLead, topic: l.isTopic, summary: l.isSummary, full: l.isFull || l.fullMark, short: l.isShort },
    files: l.files.map((f) => ({ id: f.id, name: f.name, kind: f.kind, type: f.type, size: f.size })),
    gate,
  };
}
