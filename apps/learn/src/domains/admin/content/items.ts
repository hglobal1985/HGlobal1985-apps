/** 「內容」清單的每一項：從記憶體裡的目錄和相簿整理出來，不另外存一份；目錄和相簿都沒變就用上次整理好的。 */
import type { Ctx } from "../../../kernel/ctx.ts";
import { ranksOf } from "../../../kernel/org.ts";
import { ALL_CENTERS, AMWAY, byHq, centersIn, clock, HEAD_LABEL, HQ_UNIT, type LibKind, type LibRow, type LibWho, norm, scopeKey, sizeText, twDay, type ViewScope } from "../../../shared.ts";
import { type Folder, folderPath, foldersOf, sorted } from "../../albums/book.ts";
import { courseTags, lessonTags, type Reach } from "../../catalog/access.ts";
import { coverOf, lessonPic, secondsOf } from "../../catalog/cards.ts";
import { belongOf, isLost, seriesOf } from "../../catalog/where.ts";
import type { Catalog, Course, Lesson } from "../../catalog/types.ts";
import { lessonPath } from "../../social/talk.ts";

export type Item = {
  /** c:課程、l:教材、b:相簿（區塊）。 */
  id: string;
  course: Course;
  lesson: Lesson | null;
  album: Folder | null;
  /** 活動（還沒結束的課程）每天會變，要用的時候才算：kindAt()。 */
  kind: Exclude<LibKind, "event">;
  title: string;
  /** 搜尋看這一串。 */
  hay: string;
  /** cat:、brand:、series:、unit:、place:。 */
  tags: ReadonlySet<string>;
  at: string;
  on: string;
};
const lessonKind = (l: Lesson): Item["kind"] => (!l.media ? "file" : l.media.type === "audio" ? "audio" : l.isShort ? "short" : "video");
/** 哪裡辦的、哪一個中心；series:none＝還沒歸到系列（中心辦的不算）。 */
const units = (x: Course): string[] => [
  ...x.hosts.flatMap((h) => (h.unit ? [`unit:${h.unit}`] : [])),
  ...(centersIn(x.hosts).length ? [`place:${ALL_CENTERS}`] : []),
  ...(byHq(x.hosts, x.guidanceUnit) ? [`place:${HQ_UNIT}`] : []),
  ...(x.hosts.some((h) => h.name === AMWAY) ? ["place:amway"] : []),
  ...(x.head !== "brands" && isLost(x) ? ["series:none"] : []),
];
const about = (x: Course): string[] => [x.title, belongOf(x), seriesOf(x)?.name ?? "", ...x.brands.map((b) => b.name), ...x.cats, ...x.hosts.map((h) => h.name)];

function build(cat: Catalog, albums: readonly Folder[]): Map<string, Item> {
  const out = new Map<string, Item>();
  const add = (x: Omit<Item, "hay" | "tags"> & { words: string[]; tags: string[] }) => {
    const { words, tags, ...rest } = x;
    out.set(x.id, { ...rest, hay: norm(words.join(" ")), tags: new Set(tags) });
  };
  for (const x of cat.list) {
    add({ id: `c:${x.id}`, course: x, lesson: null, album: null, kind: "course", title: x.title, words: about(x), tags: [...courseTags(x), ...units(x)], at: x.updatedAt, on: x.starts ?? "" });
    for (const l of [...x.lessons, ...x.full])
      add({
        id: `l:${l.id}`, course: x, lesson: l, album: null, kind: lessonKind(l), title: l.title, at: l.made || x.createdAt, on: l.on ?? x.starts ?? "",
        words: [l.title, ...about(x), l.block?.title ?? "", ...l.people.map((p) => p.person.name), ...l.words, ...l.files.map((f) => f.name)], tags: [...lessonTags(l).filter((t) => !t.startsWith("kw:")), ...units(x)],
      });
  }
  for (const f of albums) {
    const [x, b] = [f.course, f.block];
    if (!x || !b) continue;
    const newest = (key: "at" | "on") => f.shots.reduce((a, s) => ((s[key] ?? "") > a ? s[key]! : a), "");
    add({ id: `b:${b.id}`, course: x, lesson: null, album: f, kind: "album", title: b.title || x.title, words: [b.title, ...about(x), ...b.cats, ...b.brands.map((y) => y.name)], tags: [...courseTags(x), ...b.cats.map((y) => `cat:${y}`), ...b.brands.map((y) => `brand:${y.id}`), ...units(x)], at: newest("at"), on: newest("on") });
  }
  return out;
}
type Kept = { cat: Catalog; albums: readonly Folder[]; items: Map<string, Item> };
/** 全站的（還沒照權限過濾）。 */
export async function itemsOf(c: Ctx): Promise<Map<string, Item>> {
  const [cat, all] = await Promise.all([c.catalog(), foldersOf(c)]);
  const had = c.mem.note<Kept>("content");
  if (had?.cat === cat && had.albums === all) return had.items;
  const items = build(cat, all.filter((f) => f.group === "block"));
  c.mem.keep("content", { cat, albums: all, items } satisfies Kept, 3600_000);
  return items;
}
/** 他改得到的：課程要能編課程資料，影片、相簿要能動教材。 */
export const canTouch = (reach: Reach, x: Item): boolean => reach.all || (x.lesson || x.album ? reach.materials(x.course) : reach.course(x.course).edit);
/** 要報名、還沒結束的＝活動。 */
export const kindAt = (x: Item, today: string): LibKind => (x.kind === "course" && x.course.kind === "course" && (x.course.ends ?? x.course.starts ?? "") >= today ? "event" : x.kind);

/** 符合哪幾個「誰能看」：範圍一個，另外加獎銜限制、指定邀請。 */
export const whoKeys = (x: Course): LibWho[] => [scopeKey(x.scope), ...(x.inviteOnly ? (["invite"] as const) : x.minRank === "none" ? [] : (["rank"] as const))];
const SCOPE: Record<ViewScope, string> = { all: "所有人", members: "登入會員", hglobal: "寰宇夥伴", center: "中心會員", link_login: "有連結的會員", link_guest: "有連結的人" };
function whoText(x: Course, rank: (code: string) => string): string {
  if (x.status !== "published") return x.status === "archived" ? "報過名的人" : "只有編輯的人";
  if (x.inviteOnly) return "指定邀請";
  const r = x.minRank === "none" ? "" : `${rank(x.minRank)}以上`;
  return r && x.scope !== "all" ? `${SCOPE[x.scope]}・${r}` : r || SCOPE[x.scope];
}
const md = (day: string): string => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
function subOf(x: Item, kind: LibKind): string {
  const { course: k, lesson: l, album: a } = x;
  if (a) return `${a.shots.length} 張`;
  if (l) {
    if (l.media) return secondsOf(l) ? clock(secondsOf(l)) : "還不知道多長";
    const f = l.files[0];
    return !f ? "還沒有內容" : f.kind === "link" ? "連結" : [f.type.toUpperCase(), sizeText(f.size)].filter(Boolean).join("・");
  }
  if (kind === "event") return k.ends && k.ends !== k.starts ? `${md(k.starts!)}～${md(k.ends)}` : md(k.starts!);
  return k.learn.length ? `${k.learn.length} ${k.kind === "list" ? "支" : "堂"}` : k.lessons.length ? `${k.lessons.length} 個檔案` : "還沒有內容";
}
/** 清單的一列；n 要另外問資料庫（list.ts）。 */
export async function rowMaker(c: Ctx): Promise<(x: Item) => Omit<LibRow, "n">> {
  const ranks = new Map((await ranksOf(c)).map((r) => [r.code, r.name]));
  const today = twDay(c.ms);
  return (x) => {
    const { course: k, lesson: l, album: a } = x;
    const kind = kindAt(x, today);
    const at = l || a ? `《${k.title}》` : belongOf(k) || (k.hosts.length ? k.hosts : k.brands).map((h) => h.name).join("、") || HEAD_LABEL[k.head];
    return {
      id: x.id, kind, title: x.title, sub: subOf(x, kind), state: k.status, who: whoText(k, (code) => ranks.get(code) ?? code),
      // 系列只有一門課、名稱一樣的，不用寫兩次。
      at: at === x.title ? "" : at,
      pic: l ? lessonPic(l) : a ? sorted(a.shots)[0]!.pic : coverOf(k.art, k.series?.art),
      path: l ? lessonPath(l) : a ? folderPath(a) : k.path,
      edit: `/studio/${k.id}${l ? `?lesson=${l.id}` : a ? `?block=${a.key}` : ""}`,
      unit: !l && !a && k.needsEnroll ? "人報名" : "次",
    };
  };
}
