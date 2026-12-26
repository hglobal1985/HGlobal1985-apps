/**
 * 分享預覽卡（LINE、Facebook 看到的標題、說明、圖片），也是瀏覽器分頁上的標題。
 * 課程、教材、系列、品牌在這裡；別區的網址由那一區的 card 回答。都沒有＝網站自己的預覽卡，說明放一句學習金句。
 * 圖片一定要是 JPG 或 PNG（LINE 讀不懂 WebP）：自己的圖加 &og=1。
 */
import type { CardPage, PageCard } from "../../kernel/at.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { ranksOf } from "../../kernel/org.ts";
import type { Meta } from "../../shell/types.ts";
import { type At, cardTitle, lessonLine, shareNoOf } from "../../shared.ts";
import { pubUrl, whosOf } from "../catalog/cards.ts";
import type { Art, Catalog, Course, Lesson } from "../catalog/types.ts";
import { partsOf } from "./at.ts";

/** 不讓搜尋引擎收錄的頁：個人的、後台、要有邀請才進得去的。 */
const PRIVATE = /^\/(me|admin|chat|studio|gate|join|review-invite|line|f|listen|dev)(\/|$)/;

export async function metaOf(c: Ctx, path: string, search: string, at: At | null): Promise<Meta> {
  const page: CardPage = { path, parts: partsOf(path), q: new URLSearchParams(search), at };
  const [share, quotes, card] = await Promise.all([c.settings("share"), c.settings("quotes"), cardOf(c, page)]);
  const q = new URLSearchParams(search);
  q.delete("openExternalBrowser");
  const rest = q.toString().replace(/=(?=&|$)/g, "");
  const quote = share.showQuote ? quotes.list[Math.floor(Math.random() * quotes.list.length)]?.text : undefined;
  return {
    title: card?.title || cardTitle(share, card?.name),
    description: card?.description || quote || share.fallback || share.site,
    url: c.url.origin + path + (rest ? `?${rest}` : ""),
    image: card?.image ? new URL(card.image, c.url.origin).href : null,
    ...(card?.name ? { name: card.name } : {}),
    ...(card?.first ? { first: card.first } : {}),
    ...(PRIVATE.test(path) || at?.kind === "none" || at?.kind === "locker" || at?.kind === "pick" || (at?.kind === "person" && !card?.index) ? { index: false } : {}),
  };
}
async function cardOf(c: Ctx, page: CardPage): Promise<PageCard | null> {
  for (const d of c.app.domains) {
    const hit = await d.card?.(c, page);
    if (hit) return hit;
  }
  return contentCard(c, page);
}
async function contentCard(c: Ctx, { at, q }: CardPage): Promise<PageCard | null> {
  if (at?.kind === "center" || at?.kind === "brand") {
    const b = at.kind === "brand" ? (await c.catalog()).brands.get(at.id) : undefined;
    return at.title ? { name: at.title, image: b && (b.bg ?? b.logo) ? ogImage((b.bg ?? b.logo)!, b.ver) : null } : null;
  }
  if (at?.kind !== "course" && at?.kind !== "series") return null;
  const cat = await c.catalog();
  if (at.kind === "series") {
    const s = cat.series.get(at.id);
    return s ? { name: s.title, image: artImage(s.art) } : null;
  }
  const x = cat.courses.get(at.id);
  if (x?.status !== "published") return null;
  const l = lessonAt(x, q);
  if (l) return lessonCard(c, l, x);
  const away = awayLesson(cat, x, q);
  return away ? lessonCard(c, away) : { name: x.title, image: artImage(x.art) };
}
const asked = (x: Course, q: URLSearchParams): string | null | undefined => {
  const no = shareNoOf(q);
  return no === null ? q.get("lesson") : x.byNo.get(no);
};
/** 網址指的是課程頁上的哪一筆教材（?3、?lesson=編號）；區塊（?b=2）、找不到＝整門課。 */
export function lessonAt(x: Course, q: URLSearchParams): Lesson | null {
  const id = asked(x, q);
  return (id && (x.items.find((l) => l.id === id) ?? x.full.find((l) => l.id === id))) || null;
}
/** 分享的時候在這門課、後來搬到別門課的那一筆教材。 */
function awayLesson(cat: Catalog, x: Course, q: URLSearchParams): Lesson | null {
  const l = cat.lessons.get(asked(x, q) ?? "");
  return l && l.course !== x && l.course.status === "published" && !lessonAt(x, q) ? l : null;
}
/** 教材搬走了：以前分享的網址要去的新網址（從幾分幾秒看、誰邀請的照樣帶著）；沒有搬走就回 null。 */
export function lessonMoved(cat: Catalog, courseId: string, search: string): string | null {
  const q = new URLSearchParams(search);
  const x = cat.courses.get(courseId);
  const l = x && awayLesson(cat, x, q);
  if (!l) return null;
  q.delete(String(shareNoOf(q) ?? "lesson"));
  const rest = q.toString();
  return `${l.course.path}?${l.no ?? `lesson=${encodeURIComponent(l.id)}`}${rest ? `&${rest}` : ""}`;
}
/** 一筆教材的卡片：「課程 – 教材 – 上台者獎銜」，圖是那支影片自己的畫面。短影音的分享卡也用這一份，只換圖。 */
export async function lessonCard(c: Ctx, l: Lesson, on: Course = l.course): Promise<PageCard> {
  const names = new Map((await ranksOf(c).catch(() => [])).map((r) => [r.code, r.name]));
  const who = await whosOf(c, { rankName: (k) => (k === "none" ? "" : (names.get(k) ?? "")) }, l.people);
  return { title: lessonLine(on.title, l.title, who), image: lessonImage(l) ?? artImage(on.art) };
}

/** 自己的圖做成 LINE 讀得懂的 JPG。 */
export const ogImage = (key: string, ver: number): string => `${pubUrl(key, ver)}&og=1`;
const artImage = (a: Art): string | null => (a.cover ?? a.edm ? ogImage((a.cover ?? a.edm)!, a.ver) : null);
function lessonImage(l: Lesson): string | null {
  if (l.cover ?? l.still) return ogImage((l.cover ?? l.still)!, l.ver);
  if (l.media?.type === "gj") return `/api/v2/gj/${l.media.ref}.jpg?og=1`;
  return l.media?.type === "youtube" ? `https://i.ytimg.com/vi/${l.media.ref}/hqdefault.jpg` : null;
}
