/**
 * 搜尋要翻的「書」：課程、教材、系列、品牌、中心、人物、食譜、照片、檔案，每一筆整理成幾段文字。
 * 從記憶體裡的目錄做出來，目錄沒變就用上次做好的；讀它不花資料庫。
 */
import type { Ctx } from "../../kernel/ctx.ts";
import { type FoundKind, type RecipeCard, type Unit, centersIn, isListed } from "../../shared.ts";
import { type Folder, type Shot, foldersOf } from "../albums/book.ts";
import type { Attach, Brand, Catalog, Course, Lesson, Person, Series } from "../catalog/index.ts";
import { belongOf, seriesOf } from "../catalog/where.ts";
import { type CenterBook, bookOf, centersList, infoOf, nameOf } from "../centers/data.ts";
import { recipesOn } from "../recipes/data.ts";
import { soundsOf } from "./sound.ts";

export type Thing =
  | { kind: "lesson"; x: Lesson } | { kind: "course"; x: Course } | { kind: "series"; x: Series } | { kind: "brand"; x: Brand } | { kind: "person"; x: Person }
  | { kind: "center"; x: Unit } | { kind: "recipe"; x: RecipeCard } | { kind: "photo"; x: { f: Folder; s: Shot } } | { kind: "file"; x: { l: Lesson; f: Attach } };
export type Doc = Thing & {
  id: string;
  /** 第一段是名稱，前 strong 段是重要的（系列、分享人），後面是順便找得到的。 */
  parts: string[];
  strong: number;
  hay: string;
  day: string;
  /** 純教材的卡：只是相近的時候排在課程後面。 */
  late: boolean;
  /** 每一段的讀音；用到才算。 */
  sounds?: number[][];
};
const SEP = "\u0001";
const low = (s: string): string => s.normalize("NFKC").toLowerCase();
/** 日期的各種寫法：打 11/3、2026/11、11月3日 都找得到。 */
export function dayForms(d: string | null | undefined): string[] {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(d ?? "");
  if (!m) return [];
  const [, y, mo, da] = m as unknown as [string, string, string, string];
  const [n, k] = [String(Number(mo)), String(Number(da))];
  return [`${y}/${n}/${k}`, `${y}/${mo}/${da}`, `${y}-${mo}-${da}`, `${n}/${k}`, `${mo}/${da}`, `${y}年${n}月${k}日`, `${y}年${n}月`, `${n}月${k}日`, `${y}${mo}${da}`];
}
export const soundsIn = (d: Doc): number[][] => (d.sounds ??= d.parts.slice(0, Math.max(d.strong, 3)).map(soundsOf));
function doc(t: Thing, id: string, main: (string | null | undefined)[], rest: (string | null | undefined)[], day = "", late = false): Doc {
  const strong = main.filter(Boolean).map((s) => low(s!));
  const parts = [...strong, ...rest.filter(Boolean).map((s) => low(s!))];
  return { ...t, id, parts, strong: strong.length, hay: parts.join(SEP), day, late };
}

/** 別的區自己組一本（檔案庫搜尋自己的檔案）：名稱、順便找得到的字、日期。 */
export const bookDoc = (id: string, main: (string | null | undefined)[], rest: (string | null | undefined)[], day = ""): Doc => doc({ kind: "file", x: null as never }, id, main, rest, day);

const books = new WeakMap<Catalog, Doc[]>();
type Rank = (code: string) => string;
function fromCatalog(cat: Catalog, rank: Rank): Doc[] {
  const had = books.get(cat);
  if (had) return had;
  const out: Doc[] = [];
  const cats = (b: { cats: string[]; brands: Brand[] }) => [...b.cats, ...b.brands.map((x) => x.name)];
  for (const x of cat.list) {
    if (!isListed(x)) continue;
    const where = [belongOf(x), seriesOf(x)?.name, centersIn(x.hosts).length ? "教育中心" : "", ...x.hosts.map((h) => h.name), x.guidanceUnit, ...cats(x), x.place, ...dayForms(x.starts), ...dayForms(x.ends)];
    const lead = x.lead?.people.map((p) => p.person.name) ?? [];
    out.push(doc({ kind: "course", x }, x.id, [x.title, seriesOf(x) && belongOf(x), ...lead], [...where, x.about.slice(0, 200), x.art.edm ? "EDM 海報" : ""], x.starts ?? x.createdAt.slice(0, 10), x.kind === "list"));
    for (const l of x.lessons) {
      // 分享人只看這一堂自己的：不然搜一個名字，會把整門課都當成他的。
      const who = l.people.flatMap((p) => [p.person.name, rank(p.rank), p.title]);
      const day = l.on ?? x.starts ?? x.createdAt.slice(0, 10);
      out.push(doc({ kind: "lesson", x: l }, l.id, [l.title, ...who, l.block?.title], [x.title, ...where, ...(l.block ? cats(l.block) : []), ...dayForms(l.on)], day, x.kind === "list"));
      for (const f of l.files) if (f.kind === "file" && f.name && !low(f.name).includes(low(l.title))) out.push(doc({ kind: "file", x: { l, f } }, f.id, [f.name], [l.title, x.title], day));
    }
  }
  for (const s of cat.series.values()) out.push(doc({ kind: "series", x: s }, s.id, [s.title || s.name], [s.name, s.host?.name]));
  for (const b of cat.brands.values()) out.push(doc({ kind: "brand", x: b }, b.id, [b.name], b.cats));
  for (const p of cat.people.values()) out.push(doc({ kind: "person", x: p }, p.id, [p.name], [p.code, ...new Set(p.lessons.flatMap((l) => l.people.filter((q) => q.person === p).flatMap((q) => [rank(q.rank), q.title])))]));
  books.set(cat, out);
  return out;
}
const albums = new WeakMap<Folder[], Doc[]>();
const centers = new WeakMap<CenterBook, Doc[]>();

/** 全部的書；kinds＝只要哪幾種。 */
export async function docsOf(c: Ctx, rank: Rank, kinds?: readonly FoundKind[]): Promise<Doc[]> {
  const want = (k: FoundKind) => !kinds || kinds.includes(k);
  const [cat, folders, book, units, recipes] = await Promise.all([c.catalog(), want("photo") ? foldersOf(c) : [], want("center") ? bookOf(c) : null, want("center") ? centersList(c) : [], want("recipe") ? recipeDocs(c) : []]);
  let photos = albums.get(folders);
  if (!photos) albums.set(folders, (photos = folders.flatMap((f) => f.shots.filter((s) => s.text || s.note).map((s) => doc({ kind: "photo", x: { f, s } }, s.id, [f.title, s.text.slice(0, 300)], [f.sub, s.note, ...dayForms(s.on)], s.on ?? s.at.slice(0, 10))))));
  let places = book && centers.get(book);
  if (book && !places) centers.set(book, (places = units.map((u) => doc({ kind: "center", x: u }, u.id, [nameOf(book, u)], [u.name, infoOf(book, u.id).address]))));
  const all = [...fromCatalog(cat, rank), ...(places ?? []), ...recipes, ...photos];
  return kinds ? all.filter((d) => kinds.includes(d.kind)) : all;
}
async function recipeDocs(c: Ctx): Promise<Doc[]> {
  const had = c.mem.note<Doc[]>("find.recipes");
  if (had) return had;
  const list = (await recipesOn(c)).map((x) => doc({ kind: "recipe", x }, x.id, [x.title, x.kind.name], ["皇后鍋食譜", x.by, x.center], x.at.slice(0, 10)));
  c.mem.keep("find.recipes", list, 120_000);
  return list;
}
