/** 找課：在原地打開一格，下面列出裡面有什麼。每一種都是同一種格式；按住封面先看一眼，用的是同一份的前三筆。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { facesFor, facesOf } from "../../kernel/faces.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { ranksOf } from "../../kernel/org.ts";
import { type DepotFiles, type FindInside, GATE_TEXT, inOurSystem, type Tile, centerTitle, clock, sizeText, twDay } from "../../shared.ts";
import { folderOf, groupsOf, myFolders, sorted } from "../albums/book.ts";
import { type Brand, type Course, type Lesson, brandPath, centerPath, courseCover, coverOf, lessonPic, logoOf, pubUrl, seriesPath } from "../catalog/index.ts";
import { bookOf, centersList, coursesOf, coverPics, nameOf } from "../centers/data.ts";
import { allOf, pathOf, rosterId, saysOf } from "../people/who.ts";
import { askStar } from "../ask/target.ts";
import { followOf } from "../social/follow.ts";
import { newest } from "./brand.ts";
import { lessonsOfBrand, shown } from "./heads.ts";
import { FACE_Y, lately } from "./menu.ts";
import { starLessons, starSays } from "./people.ts";
import { rowNames, seriesOrder, shownIn } from "./series.ts";
import { courseTile, lessonTile } from "./tiles.ts";

const PAGE = 60;
type Inside = Omit<FindInside, "kind" | "id">;
type Kind = FindInside["kind"];
/** 還沒做成 Tile 的一筆：只有這一頁要給的才做。 */
type Make = () => Tile;

/** 一頁一頁給：after＝從第幾筆開始。 */
const cut = (c: Ctx, all: readonly Make[]): Pick<Inside, "items" | "total" | "next"> => {
  const from = c.qn("after", 0, 0, 1e5);
  return { items: all.slice(from, from + PAGE).map((f) => f()), total: all.length, next: from + PAGE < all.length ? String(from + PAGE) : null };
};
const lessonsIn = (list: readonly Course[]): number => new Set(list.flatMap((x) => x.learn.map((l) => l.id))).size;
const sayOf = (courses: number, lessons: number): string[] => [courses ? `${courses} 門課` : "", lessons ? `${lessons} 個教材` : ""].filter(Boolean);
/** 訂閱和點閱：放進標題下面。 */
async function subs(c: Ctx, kind: "series" | "brand" | "center", id: string, say: string[]): Promise<Pick<Inside, "follow" | "say">> {
  const { follow, views } = await followOf(c, c.viewer?.id ?? null, kind, id);
  return { follow: { ...follow, kind, id }, say: views > 0 ? [...say, `${views.toLocaleString("en-US")} 次點閱`] : say };
}
/** 這一筆還在，但這個人現在沒有可以看的：不可以說「已經移除」。 */
const shut = (c: Ctx, what: string, why = `${what}目前沒有可以給你看的課`): never => (c.unknown ? fail(503, "busy", GATE_TEXT.busy) : fail(404, "closed", c.viewer ? why : `登入以後才看得到${what}`));

async function series(c: Ctx, id: string): Promise<Inside> {
  const [cat, g, reach] = await Promise.all([c.catalog(), c.gate(), c.reach()]);
  const s = cat.series.get(id) ?? notFound("這個系列");
  const list = seriesOrder(s, shownIn(s, g, reach, twDay(c.ms)));
  const first = list[0] ?? (reach.all ? null : shut(c, "這個系列"));
  const row = rowNames(s, s.courses.filter((x) => g.course(x).see));
  return {
    title: s.title || s.name, path: seriesPath(s), pic: coverOf(s.art, null) ?? (first && coverOf(first.art, null)), logo: false, tint: first?.tint ?? "",
    edit: reach.all ? `/admin/series/${s.id}` : null, ...(await subs(c, "series", s.id, sayOf(list.length, lessonsIn(list)))),
    // 同一個系列：名稱寫「第幾梯」「幾月幾日」，和系列頁一樣；完整的課名在第二行。
    ...cut(c, list.map((x) => () => ({ ...courseTile(g, x), title: row(x), ...(row(x) === x.title ? {} : { sub: x.title }) }))),
  };
}
async function brand(c: Ctx, id: string): Promise<Inside> {
  const [cat, g, reach] = await Promise.all([c.catalog(), c.gate(), c.reach()]);
  const b: Brand = cat.brands.get(id) ?? notFound("這個品牌");
  const courses = lately(shown(g, cat.list, twDay(c.ms)).filter((x) => x.brands.includes(b)));
  const lessons = newest(lessonsOfBrand(cat, g, b));
  if (!courses.length && !lessons.length && !reach.all) return shut(c, "這個品牌");
  return {
    title: b.name, path: brandPath(b), pic: b.bg ? { src: pubUrl(b.bg, b.ver) } : logoOf(b), logo: !b.bg, tint: b.bgColor, edit: reach.all ? `/admin/brands?id=${b.id}` : null, ...(await subs(c, "brand", b.id, sayOf(courses.length, lessons.length))),
    ...cut(c, [...courses.map((x) => () => courseTile(g, x)), ...lessons.map((l) => () => lessonTile(g, l))]),
  };
}
async function center(c: Ctx, id: string): Promise<Inside> {
  const [cat, g, book, units] = await Promise.all([c.catalog(), c.gate(), bookOf(c), centersList(c)]);
  const u = units.find((x) => x.id === id) ?? notFound("這個中心");
  const list = lately(shown(g, coursesOf(cat, u), twDay(c.ms)));
  return {
    title: nameOf(book, u), path: centerPath(cat, u.id), pic: coverPics(book, u.id)[0] ?? list.map((x) => courseCover(x)).find((p) => p) ?? null, logo: false, tint: "", edit: null, ...(await subs(c, "center", u.id, sayOf(list.length, lessonsIn(list)))),
    ...cut(c, list.map((x) => () => courseTile(g, x))),
  };
}
/** 演講的縮圖：課程的（課程自己的 → 系列的）優先，都沒有才用影片的（杜杜龍 2026-12-27）。只有人物這裡這樣排，別的清單照舊先用影片的。 */
export const talkPic = (l: Lesson) => coverOf(l.course.art, l.course.series?.art ?? null) ?? lessonPic(l) ?? courseCover(l.course);
/** 寰宇明星：他是誰（照片、名字、獎章、傳統職業、中心），下面是他分享過的教材，新的在前面。會員編號不寫出來。 */
async function person(c: Ctx, id: string): Promise<Inside> {
  const [cat, g, reach, ranks, faces] = await Promise.all([c.catalog(), c.gate(), c.reach(), ranksOf(c), facesOf(c)]);
  const who = allOf(cat, id);
  const p = who[0] ?? notFound("這一位");
  const card = await c.roster.card(rosterId(p));
  if (!inOurSystem(card) && !reach.all) return notFound("這一位");
  const lessons = newest(starLessons(g, who));
  if (!lessons.length && !reach.all) return shut(c, "這一位分享的內容", "他分享的內容，你現在的身分看不到");
  const says = saysOf(card, p, ranks);
  const pic = facesFor(faces, card, p.id)[0];
  const say = [card?.center ? centerTitle(card.center.name) : "", `${lessons.length} 個教材`].filter(Boolean);
  return {
    title: says.name, path: pathOf(card, p), pic: pic ? { src: pic, ratio: 1, y: FACE_Y } : null, logo: false, tint: "", edit: null, say, who: { ...starSays({ card: card ?? undefined, says }), ask: await askStar(c, g, who) },
    // 還沒加入行動大學的人沒有頻道，不能訂閱。
    follow: card?.registered && card.id !== c.viewer?.id ? { ...(await followOf(c, c.viewer?.id ?? null, "channel", card.id)).follow, kind: "channel", id: card.id } : null,
    ...cut(c, lessons.map((l) => () => ({ ...lessonTile(g, l), pic: talkPic(l) }))),
  };
}
async function album(c: Ctx, id: string): Promise<Inside> {
  const mine = await myFolders(c);
  const x = (await groupsOf(c, mine)).find((k) => k.key === id) ?? notFound("這一類相簿");
  const list = sorted(mine.filter((f) => f.group === id).map((f) => ({ f, on: f.shots.map((s) => s.on ?? "").sort().at(-1) || null, at: f.shots.map((s) => s.at).sort().at(-1) ?? "" })));
  return {
    title: x.title, path: x.path, pic: x.pics[0] ?? null, logo: false, tint: "", say: [`${x.folders} 本相簿`, `${x.photos} 張`], edit: null, follow: null,
    ...cut(c, list.map(({ f }) => () => {
      const k = folderOf(f);
      return { kind: "photo", id: `${id}/${f.key}`, path: k.path, title: k.title, sub: [k.sub, `${k.count} 張`].filter(Boolean).join("・"), pic: k.pics[0] ?? null, tint: "", on: k.on, seconds: 0, gate: null };
    })),
  };
}
/** 檔案照檔案庫自己的規則（誰打得開、標籤怎麼算）給，這裡只換成同一種長相。 */
async function tag(c: Ctx, id: string): Promise<Inside> {
  const from = c.qn("after", 0, 0, 1e5);
  const r = (await c.app.inside(c, `/depot/files?tag=${encodeURIComponent(id)}${from ? `&after=${from}` : ""}`)) as DepotFiles;
  const t = r.tag ?? notFound("這個標籤");
  // 外面那一格寫的是全部有幾個；這個人看不到的要說出來，不可以寫「沒有檔案」。
  const hidden = Math.max(0, t.n - r.total);
  if (!r.total && hidden) return shut(c, "這些檔案", "這些檔案你現在的身分看不到");
  return {
    title: t.name, path: t.path, pic: t.pic ?? r.items[0]?.pic ?? null, logo: !!t.pic, tint: t.pic ? t.bg : "", say: [`${r.total} 個檔案`, hidden ? `另外 ${hidden} 個你現在的身分看不到` : ""].filter(Boolean), edit: null, follow: { ...t.follow, ...t.sub }, total: r.total, next: r.next,
    items: r.items.map((f): Tile => ({
      kind: "file", id: f.id, title: f.name, pic: f.pic, tint: "", on: null, seconds: f.seconds,
      // 課程裡的檔案：到那一堂直接打開它；直接放進來的有自己的一頁。
      path: f.lesson ? `${f.lesson.path}${f.lesson.path.includes("?") ? "&" : "?"}d=${encodeURIComponent(f.id)}` : `/f/${f.id}`,
      sub: [f.pages ? `${f.pages} 頁` : f.seconds ? clock(f.seconds) : "", sizeText(f.size), f.lesson?.course ?? ""].filter(Boolean).slice(0, 2).join("・"),
      gate: f.lock ? { see: true, open: false, why: f.lock.why === "level" ? "audience" : f.lock.why, text: f.lock.text } : null,
    })),
  };
}
/** 只給「按住先看一眼」用：課程按了是直接進課程頁，不在原地打開。 */
async function course(c: Ctx, id: string): Promise<Inside> {
  const [cat, g] = await Promise.all([c.catalog(), c.gate()]);
  const x = cat.courses.get(id);
  if (!x || !shown(g, [x], twDay(c.ms)).length) return notFound("這門課");
  return { title: x.title, path: x.path, pic: courseCover(x), logo: false, tint: x.tint, say: sayOf(0, x.learn.length), edit: null, follow: null, ...cut(c, x.learn.map((l) => () => lessonTile(g, l, x))) };
}
const BY: Record<Kind, (c: Ctx, id: string) => Promise<Inside>> = { series, brand, center, person, album, tag, course };

/** GET /find/in?kind=&id=&after= */
export async function findInside(c: Ctx): Promise<FindInside> {
  const [kind, id] = [c.q("kind") as Kind, c.q("id") ?? ""];
  if (!Object.hasOwn(BY, kind) || !id) return fail(400, "bad_kind", "請先選要打開哪一格");
  return { kind, id, ...(await BY[kind](c, id)) };
}
