/** 搜尋：一個框找全站。打字的時候就跳結果，所以只用記憶體裡的目錄；要等 AI 的放在 /search/deep。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { st, write } from "../../kernel/db.ts";
import { tilesOf } from "../../kernel/tiles.ts";
import { FOUND, type FoundGroup, type FoundKind, type SearchDeep, type SearchPage, type SearchSetting, type Tile, type TileKind, type TileRef, clip, dropFillers, kindOf, norm, tileKey, twDay, wordsOf } from "../../shared.ts";
import { canSee } from "../albums/book.ts";
import { track } from "../achieve/uses.ts";
import type { Catalog, CourseGate, Lesson, Person } from "../catalog/index.ts";
import { type Doc, docsOf } from "./docs.ts";
import { type Hit, search } from "./match.ts";
import { lessonTile } from "./tiles.ts";
import { wordGroups } from "./words.ts";

/** 一開始每一組給幾筆；按「看全部」再一頁一頁拿。 */
const FIRST: Record<FoundKind, number> = { lesson: 30, course: 6, person: 6, series: 6, brand: 6, center: 6, recipe: 6, photo: 12, file: 6 };
const PAGE = 40;

/** 這個人看不看得到這一筆。鎖住的照樣列出來（寫原因）；草稿、私密、身分看不到的不列。 */
type See = (d: Doc) => boolean;
async function seeing(c: Ctx, g: CourseGate, set: SearchSetting): Promise<See> {
  const [audience, album] = await Promise.all([c.settings("audience"), c.settings("album")]);
  const heads = audience[kindOf(c.viewer)].heads;
  const hidden = new Set(album.groups.filter((x) => x.hidden).map((x) => x.key));
  const lesson = (l: Lesson) => g.course(l.course).see && g.lesson(l).see && (set.showLocked || g.lesson(l).open);
  return (d) => {
    switch (d.kind) {
      case "lesson": return lesson(d.x);
      case "file": return lesson(d.x.l);
      case "course": return g.course(d.x).see && (set.showLocked || g.course(d.x).open);
      case "series": return d.x.courses.some((x) => x.status === "published" && g.course(x).see);
      case "brand": return !!d.x.logo && heads.brands;
      case "person": return d.x.lessons.some((l) => l.course.status === "published" && lesson(l));
      case "center": return heads.centers;
      case "recipe": return heads.recipes;
      case "photo": return heads.albums && !hidden.has(d.x.f.group) && canSee(g, d.x.f);
    }
  };
}
/** 命中的那幾筆 → 畫面上的一列（圖、標題、鎖頭一次查齊）。 */
async function tilesFor(c: Ctx, g: CourseGate, list: readonly Doc[]): Promise<Tile[]> {
  const refs = list.filter((d) => d.kind !== "file").map((d): TileRef => ({ kind: d.kind as TileKind, id: d.id }));
  const by = await tilesOf(c, refs);
  return list.flatMap((d) => {
    if (d.kind === "file") return [{ ...lessonTile(g, d.x.l), id: d.id, title: d.x.f.name, sub: d.x.l.title }];
    const t = by.get(tileKey(d));
    return t ? [t] : [];
  });
}
/** 剛好是一位分享者的全名：只列他的，主講的那幾堂排最前面。 */
function byPerson(cat: Catalog, whole: string, docs: readonly Doc[]): { who: Person; hits: Hit[] } | null {
  const who = [...cat.people.values()].find((p) => p.lessons.length > 0 && norm(p.name) === whole);
  if (!who) return null;
  const hits = docs.flatMap((d): Hit[] => {
    if (d.kind !== "lesson" || !d.x.people.some((p) => p.person === who)) return [];
    return [{ d, score: d.x.people.find((p) => p.role === "speaker")?.person === who ? 6 : 5 }];
  });
  return { who, hits: hits.sort((a, b) => b.score - a.score || b.d.day.localeCompare(a.d.day)) };
}
const titleOf = (d: Doc): string => {
  switch (d.kind) {
    case "series": return d.x.title || d.x.name;
    case "course": return d.x.title;
    case "brand":
    case "person": return d.x.name;
    default: return "";
  }
};
/** 接下來可以打的詞：最後一個詞出現在名稱裡的，開頭一樣的在前、短的在前。 */
function termsOf(docs: readonly Doc[], see: See, last: string, groups: readonly string[][], whole: string): string[] {
  const out = new Map<string, number>();
  const add = (t: string, lead: boolean) => t && norm(t) !== whole && !out.has(t) && out.set(t, (lead ? 0 : 100) + t.length);
  for (const g of groups) if (g.some((t) => t.startsWith(last))) for (const t of g) add(t, t.startsWith(last));
  for (const d of docs) {
    const name = titleOf(d);
    if (name && name.length <= 24 && d.parts[0]!.includes(last) && see(d)) add(name.replace(/\s+/g, " "), d.parts[0]!.startsWith(last));
  }
  return [...out].sort((a, b) => a[1] - b[1]).slice(0, 8).map(([t]) => t);
}

const ready = async (c: Ctx) => {
  const [cat, g, set, groups] = await Promise.all([c.catalog(), c.gate(), c.settings("search"), wordGroups(c)]);
  return { cat, g, set, groups };
};
/** GET /search?q=&kind=&from=&seed= */
export async function searchPage(c: Ctx): Promise<SearchPage> {
  const q = dropFillers(clip((c.q("q") ?? "").normalize("NFKC").replace(/\s+/g, " ").trim(), 60));
  const words = wordsOf(q);
  const blank: SearchPage = { q, how: "none", groups: [], person: null, terms: [] };
  if (!words.length) return blank;
  const kind = c.q("kind") as FoundKind | null;
  const only = kind && kind in FOUND ? kind : null;
  const from = c.qn("from", 0, 0, 5000);
  const { cat, g, set, groups } = await ready(c);
  const see = await seeing(c, g, set);
  const docs = (await docsOf(c, (code) => g.rankName(code), only ? [only] : undefined)).filter(see);
  const whole = words.join("");
  const who = byPerson(cat, whole, docs);
  const found = search(docs, words, groups, set, c.qn("seed", 0, 0, 0xffffffff));
  const hits = who ? [...who.hits, ...found.hits.filter((h) => h.d.kind !== "lesson" && h.score >= 3)] : found.hits;
  const by = new Map<FoundKind, Doc[]>();
  for (const h of hits) by.set(h.d.kind, [...(by.get(h.d.kind) ?? []), h.d]);
  const parts = (Object.keys(FOUND) as FoundKind[]).filter((k) => by.has(k) && (!only || k === only)).map((k) => ({ kind: k, all: by.get(k)!, take: by.get(k)!.slice(from, from + (only ? PAGE : FIRST[k])) }));
  const tiles = await tilesFor(c, g, parts.flatMap((p) => p.take));
  const at = new Map(tiles.map((t) => [`${t.kind}:${t.id}`, t]));
  const page: FoundGroup[] = parts.map((p) => ({ kind: p.kind, total: p.all.length, items: p.take.flatMap((d) => at.get(`${d.kind === "file" ? "lesson" : d.kind}:${d.id}`) ?? []) })).filter((x) => x.items.length);
  const person = who ? ((await tilesOf(c, [{ kind: "person", id: who.who.id }])).get(tileKey({ kind: "person", id: who.who.id })) ?? null) : null;
  // 停下來看結果的那一次才記（打字打到一半的不算）；只記詞和筆數，不記是誰。
  if (c.q("done") && !from && !c.viewing) {
    const n = found.how === "exact" || who ? hits.length : 0;
    c.after(write(c.db, [st(c.db, "INSERT INTO search_log (day, q, n, found) VALUES (?, ?, 1, ?) ON CONFLICT(day, q) DO UPDATE SET n = n + 1, found = MAX(found, excluded.found)", twDay(c.ms), clip(q.toLowerCase(), 40), n)]), "記下大家在找什麼");
    track(c, "search");
  }
  return { q, how: who ? "exact" : page.length ? found.how : "none", groups: page, person, terms: only ? [] : termsOf(docs, see, words.at(-1)!, groups, whole) };
}

/** GET /search/deep?q=：意思相近的、影片裡講過的話（管逐字稿和語意的那一區登記了才有）。 */
export async function searchDeep(c: Ctx): Promise<SearchDeep> {
  const q = dropFillers(clip((c.q("q") ?? "").trim(), 60));
  const seeks = c.app.domains.flatMap((d) => (d.seek ? [d.seek] : []));
  if (!q || !seeks.length) return { near: [], lines: [] };
  const { cat, g, set } = await ready(c);
  const see = await seeing(c, g, set);
  // 這一段是加分的：AI 沒回答、額度用完就不列，不可以讓搜尋整頁出錯。
  const quiet = <T,>(p: Promise<T[]> | undefined): Promise<T[]> => (p ?? Promise.resolve([])).catch(() => []);
  const [close, lines] = await Promise.all([
    set.semanticEnabled ? Promise.all(seeks.map((s) => quiet(s.near?.(c, q)))).then((x) => x.flat()) : [],
    Promise.all(seeks.map((s) => quiet(s.lines?.(c, q, 20)))).then((x) => x.flat()),
  ]);
  const docs = new Map((close.length ? await docsOf(c, (code) => g.rankName(code)) : []).filter(see).map((d) => [`${d.kind}:${d.id}`, d]));
  const best = close.sort((a, b) => b.score - a.score).flatMap((x) => docs.get(`${x.kind}:${x.id}`) ?? []).slice(0, set.semanticLimit);
  return {
    near: await tilesFor(c, g, best.slice(0, 30)),
    lines: lines.flatMap((x) => {
      const l = cat.lessons.get(x.lesson);
      return l && g.course(l.course).see && g.lesson(l).open ? [{ tile: lessonTile(g, l), sec: x.sec, text: clip(x.text, 80) }] : [];
    }),
  };
}
