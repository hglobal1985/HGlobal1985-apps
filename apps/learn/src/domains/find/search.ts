/** 搜尋：一個框找全站。打字的時候就跳結果，所以只用記憶體裡的目錄；要等 AI 的放在 /search/deep。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { st, write } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { tilesOf } from "../../kernel/tiles.ts";
import { FOUND, type FoundGroup, type FoundKind, type HeadKey, type NearKind, type SearchDeep, type SearchMore, type SearchPage, type SearchPhotos, type SearchSetting, type SearchTry, type SearchZone, type Tile, type TileKind, type TileRef, cleanSearch, clip, dropFillers, inOurSystem, isListed, norm, tileKey, twDay, wordsOf, gateCenterFile } from "../../shared.ts";
import { canSee, findShot, myFolders, shotOf } from "../albums/book.ts";
import { track } from "../achieve/uses.ts";
import type { Catalog, CourseGate, Lesson, Person } from "../catalog/index.ts";
import { rankBar } from "../ask/target.ts";
import { allOf, rosterId } from "../people/who.ts";
import { type Doc, docsOf } from "./docs.ts";
import { type Hit, search } from "./match.ts";
import { type Close, closest, nearest } from "./near.ts";
import { lessonTile } from "./tiles.ts";
import { wordGroups } from "./words.ts";

/** 一開始每一組給幾筆；按「看全部」再一頁一頁拿。 */
const FIRST: Record<FoundKind, number> = { lesson: 30, course: 6, person: 6, series: 6, brand: 6, center: 6, recipe: 6, photo: 12, file: 6 };
const PAGE = 40;
/** 找課頁照每一區分的時候，一區先給幾筆。 */
const ZONE = 8;

/** 這個人看不看得到這一筆。鎖住的照樣列出來（寫原因）；草稿、私密、身分看不到的不列。 */
type See = (d: Doc) => boolean;
async function seeing(c: Ctx, g: CourseGate, set: SearchSetting): Promise<See> {
  const [album, menu] = await Promise.all([c.settings("album"), c.settings("heads")]);
  const hidden = new Set(album.groups.filter((x) => x.hidden).map((x) => x.key));
  const lesson = (l: Lesson) => g.course(l.course).see && g.lesson(l).see && (set.showLocked || g.lesson(l).open);
  return (d) => {
    switch (d.kind) {
      case "lesson": return lesson(d.x);
      case "file": return lesson(d.x.l);
      case "course": return g.course(d.x).see && (set.showLocked || g.course(d.x).open);
      case "series": return d.x.courses.some((x) => isListed(x) && g.course(x).see);
      case "brand": return !!d.x.logo;
      case "person": return d.x.lessons.some((l) => isListed(l.course) && lesson(l));
      case "center":
      case "recipe": return true;
      // 找課沒有放相簿的時候，照片也不會出現在找課的搜尋裡（相簿自己的頁有自己的搜尋：/search/photos）。
      case "photo": return menu.albums && !hidden.has(d.x.f.group) && canSee(g, d.x.f) && gateCenterFile(c.viewer, d.x.s.scope ?? "all", false).open;
    }
  };
}
/** 命中的那幾筆 → 畫面上的一列（圖、標題、鎖頭一次查齊）。 */
async function tilesFor(c: Ctx, g: CourseGate, list: readonly Doc[]): Promise<Tile[]> {
  const refs = list.filter((d) => d.kind !== "file").map((d): TileRef => ({ kind: d.kind as TileKind, id: d.id }));
  const by = await tilesOf(c, refs);
  return list.flatMap((d) => {
    if (d.kind === "file") return [{ ...lessonTile(g, d.x.l), kind: "file" as const, id: d.id, title: d.x.f.name, sub: d.x.l.title }];
    const t = by.get(tileKey(d));
    return t ? [t] : [];
  });
}
/** 剛好是一位分享者的全名：只列他的，主講的那幾堂排最前面。一堂都看不到的人，不說有這個人。 */
function byPerson(cat: Catalog, whole: string, docs: readonly Doc[], see: (p: Person) => boolean): { who: Person; hits: Hit[] } | null {
  const who = [...cat.people.values()].find((p) => p.lessons.length > 0 && norm(p.name) === whole && see(p));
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
    case "brand":
    case "person":
    case "center": return d.x.name;
    case "photo": return d.x.f.title;
    case "file": return d.x.f.name;
    default: return d.x.title;
  }
};
/** 名稱短、值得接著打的：教材、檔案的名稱太長，不放進建議的詞。 */
const NAMED: readonly FoundKind[] = ["course", "series", "brand", "person"];
/** 接下來可以打的詞：最後一個詞出現在名稱裡的，開頭一樣的在前、短的在前。 */
function termsOf(docs: readonly Doc[], see: See, last: string, groups: readonly string[][], whole: string): string[] {
  const out = new Map<string, number>();
  const add = (t: string, lead: boolean) => t && norm(t) !== whole && !out.has(t) && out.set(t, (lead ? 0 : 100) + t.length);
  for (const g of groups) if (g.some((t) => t.startsWith(last))) for (const t of g) add(t, t.startsWith(last));
  for (const d of docs) {
    const name = NAMED.includes(d.kind) ? titleOf(d) : "";
    if (name && name.length <= 24 && d.parts[0]!.includes(last) && see(d)) add(name.replace(/\s+/g, " "), d.parts[0]!.startsWith(last));
  }
  return [...out].sort((a, b) => a[1] - b[1]).slice(0, 8).map(([t]) => t);
}

const ready = async (c: Ctx) => {
  const [cat, g, set, groups] = await Promise.all([c.catalog(), c.gate(), c.settings("search"), wordGroups(c)]);
  return { cat, g, set, groups };
};
/** 打的字 → 找到的（照這個人看得到的過濾好、排好）。 */
async function find(c: Ctx, only?: FoundKind) {
  const q = dropFillers(clip((c.q("q") ?? "").normalize("NFKC").replace(/\s+/g, " ").trim(), 60));
  const words = wordsOf(q);
  if (!words.length) return null;
  const { cat, g, set, groups } = await ready(c);
  const see = await seeing(c, g, set);
  const docs = (await docsOf(c, (code) => g.rankName(code), only ? [only] : undefined)).filter(see);
  const whole = words.join("");
  const who = byPerson(cat, whole, docs, (p) => see({ kind: "person", x: p } as Doc));
  const found = search(docs, words, groups, set, c.qn("seed", 0, 0, 0xffffffff));
  const hits = who ? [...who.hits, ...found.hits.filter((h) => h.d.kind !== "lesson" && h.score >= 3)] : found.hits;
  return { q, words, whole, g, see, docs, groups, who, how: found.how, hits: hits.map((h) => h.d) };
}
/** 寰宇明星那一區只放寰宇、獎銜到「問 AI」門檻的人；其他上過台的人（和名冊這一刻沒有回答的）照舊列在「人物」。 */
async function starIn(c: Ctx, hits: readonly Doc[]): Promise<See> {
  const who = c.knows(2) ? hits.flatMap((d) => (d.kind === "person" ? [rosterId(d.x)] : [])) : [];
  const cards = who.length ? await c.roster.cards(who).catch(() => null) : null;
  const [cat, low] = await Promise.all([c.catalog(), rankBar(c)]);
  return (d) => {
    if (d.kind !== "person") return false;
    const card = cards?.get(rosterId(d.x));
    return inOurSystem(card) && !low(card, allOf(cat, d.x.id));
  };
}
/** 這一筆算在找課的哪一區。 */
function zonesOf(d: Doc, star: See): HeadKey[] {
  switch (d.kind) {
    case "lesson": return [d.x.course.head];
    case "course": return [d.x.head];
    case "series": return d.x.courses.filter(isListed).slice(0, 1).map((x) => x.head);
    case "brand": return ["brands"];
    case "center": return ["centers"];
    case "recipe": return ["recipes"];
    case "photo": return ["albums"];
    case "file": return ["files"];
    case "person": return star(d) ? ["people"] : [];
  }
}
/** 照每一區分：每一區找到幾個、先給前幾筆。照設定的順序；沒有找到的那幾區不給。 */
async function zonesFor(c: Ctx, g: CourseGate, hits: readonly Doc[], star: See): Promise<SearchZone[]> {
  const { list } = await c.settings("heads");
  const by = new Map<HeadKey, Doc[]>();
  for (const d of hits) for (const k of zonesOf(d, star)) by.set(k, [...(by.get(k) ?? []), d]);
  const took = list.flatMap((h) => (by.has(h.key) ? [{ key: h.key, title: h.title, all: by.get(h.key)!, take: by.get(h.key)!.slice(0, ZONE) }] : []));
  const at = new Map((await tilesFor(c, g, [...new Set(took.flatMap((z) => z.take))])).map((t) => [tileKey(t), t]));
  return took.map((z) => ({ key: z.key, title: z.title, total: z.all.length, items: z.take.flatMap((d) => at.get(tileKey(d)) ?? []), kinds: (Object.keys(FOUND) as FoundKind[]).flatMap((kind) => { const total = z.all.filter((d) => d.kind === kind).length; return total ? [{ kind, total }] : []; }) }));
}
/** GET /search?q=&seed=&zones=1（zones＝找課頁：照每一區分，groups 只留不在寰宇明星裡的那幾位和每一種的數量） */
export async function searchPage(c: Ctx): Promise<SearchPage> {
  const r = await find(c);
  if (!r) return { q: "", how: "none", groups: [], person: null, terms: [] };
  const zoned = c.q("zones") === "1";
  const star = zoned ? await starIn(c, r.hits) : () => false;
  const parts = (Object.keys(FOUND) as FoundKind[]).flatMap((kind) => {
    const all = r.hits.filter((d) => d.kind === kind);
    return all.length ? [{ kind, total: all.length, take: zoned ? all.filter((d) => kind === "person" && !star(d)).slice(0, FIRST[kind]) : all.slice(0, FIRST[kind]) }] : [];
  });
  const [tiles, zones] = await Promise.all([tilesFor(c, r.g, parts.flatMap((p) => p.take)), zoned ? zonesFor(c, r.g, r.hits, star) : undefined]);
  const at = new Map(tiles.map((t) => [t.id, t]));
  const groups: FoundGroup[] = parts.map((p) => ({ kind: p.kind, total: p.total, items: p.take.flatMap((d) => at.get(d.id) ?? []) })).filter((x) => zoned || x.items.length);
  const ref = r.who && { kind: "person" as const, id: r.who.who.id };
  const person = ref ? ((await tilesOf(c, [ref])).get(tileKey(ref)) ?? null) : null;
  return { q: r.q, how: r.who ? "exact" : groups.length ? r.how : "none", groups, person, terms: termsOf(r.docs, r.see, r.words.at(-1)!, r.groups, r.whole), ...(zones ? { zones } : {}) };
}
/** GET /search/more?q=&kind=&after=；或 &zone=（找課的那一區全部，可以再加 &kind= 只看一種） */
export async function searchMore(c: Ctx): Promise<SearchMore> {
  const zone = c.q("zone") as HeadKey | null;
  const kind = c.q("kind") as FoundKind;
  if (zone) {
    if (kind && !(kind in FOUND)) return fail(400, "bad_kind", "請先選要看哪一種");
    const r = await find(c);
    const star = await starIn(c, r?.hits ?? []);
    return part(c, r?.g, (r?.hits ?? []).filter((d) => (!kind || d.kind === kind) && zonesOf(d, star).includes(zone)));
  }
  if (!(kind in FOUND)) return fail(400, "bad_kind", "請先選要看哪一種");
  const r = await find(c, kind);
  return part(c, r?.g, r?.hits.filter((d) => d.kind === kind) ?? []);
}
async function part(c: Ctx, g: CourseGate | undefined, all: readonly Doc[]): Promise<SearchMore> {
  const from = c.qn("after", 0, 0, 5000);
  return { items: g ? await tilesFor(c, g, all.slice(from, from + PAGE)) : [], next: from + PAGE < all.length ? String(from + PAGE) : null, total: all.length };
}

/** 照意思找到的是哪一種東西：按下去去哪裡、長什麼樣子。 */
const AS: Record<NearKind, TileKind> = { course: "course", intro: "course", lesson: "lesson", section: "block", series: "series", center: "center", edm: "photo", photo: "photo" };
const FIRST_NEAR = 30;
/** 看得到的 → 畫面上的一列；介紹、海報、照片的第二行寫是哪一段字像。 */
async function nearTiles(c: Ctx, cat: Catalog, g: CourseGate, set: SearchSetting, see: See, list: readonly Close[], all: boolean): Promise<Pick<SearchDeep, "near" | "more">> {
  const docs = list.length ? new Map((await docsOf(c, (code) => g.rankName(code), ["course", "lesson", "series", "center", "photo"])).map((d) => [tileKey(d), d])) : new Map<string, Doc>();
  const can = (r: TileRef): boolean => {
    const k = r.kind === "block" ? cat.blocks.get(r.id) : undefined;
    if (k) return g.course(k.course).see && g.block(k).see && (set.showLocked || g.block(k).open);
    const d = docs.get(tileKey(r));
    return !!d && see(d);
  };
  const once = new Map<string, { x: Close; r: TileRef }>();
  for (const x of list) {
    const r: TileRef = { kind: AS[x.kind], id: x.id };
    if (!once.has(tileKey(r)) && can(r)) once.set(tileKey(r), { x, r });
  }
  const take = [...once.values()].slice(0, all ? undefined : FIRST_NEAR);
  const by = await tilesOf(c, take.map((o) => o.r));
  const near = take.flatMap(({ x, r }) => {
    const t = by.get(tileKey(r));
    return t ? [x.kind === "intro" || r.kind === "photo" ? { ...t, sub: clip(x.txt, 40) } : t] : [];
  });
  return { near, more: once.size - take.length };
}
/** 這幾段是加分的：AI 沒回答、額度用完就不列，不可以讓搜尋整頁出錯。 */
const quiet = <T,>(p: Promise<T[]> | undefined): Promise<T[]> => (p ?? Promise.resolve([])).catch(() => []);
const asked = (c: Ctx): string => dropFillers(clip((c.q("q") ?? "").trim(), 60));

/** GET /search/deep?q=&n=&all=：意思相近的、影片裡講過的話、檔案裡寫到的。停下來看結果才會問，順便記下大家在找什麼。 */
export async function searchDeep(c: Ctx): Promise<SearchDeep> {
  const q = asked(c);
  if (!q) return { near: [], more: 0, lines: [], pages: [] };
  const all = c.q("all") === "1";
  if (!c.viewing && !all) {
    // 只記詞和找到幾筆，不記是誰。
    c.after(write(c.db, [st(c.db, "INSERT INTO search_log (day, q, n, found) VALUES (?, ?, 1, ?) ON CONFLICT(day, q) DO UPDATE SET n = n + 1, found = MAX(found, excluded.found)", twDay(c.ms), clip(q.toLowerCase(), 40), c.qn("n", 0, 0, 9999))]), "記下大家在找什麼");
    track(c, "search");
  }
  const { cat, g, set } = await ready(c);
  const seeks = all ? [] : c.app.domains.flatMap((d) => d.seek ?? []);
  const [see, close, lines, pages] = await Promise.all([
    seeing(c, g, set),
    quiet(nearest(c, q, set)),
    Promise.all(seeks.map((x) => quiet(x.lines?.(c, q, 20)))).then((x) => x.flat()),
    Promise.all(seeks.map((x) => quiet(x.pages?.(c, q, 10)))).then((x) => x.flat()),
  ]);
  return {
    ...(await nearTiles(c, cat, g, set, see, close, all)),
    lines: lines.flatMap((x) => {
      const l = cat.lessons.get(x.lesson);
      return l && g.course(l.course).see && g.lesson(l).open ? [{ tile: lessonTile(g, l), sec: x.sec, text: clip(x.text, 80) }] : [];
    }),
    pages: pages.flatMap((x) => {
      const l = cat.lessons.get(x.lesson);
      const f = l?.files.find((y) => y.id === x.file);
      return l && f && g.course(l.course).see && g.lesson(l).open ? [{ tile: lessonTile(g, l), file: f.id, name: f.name, page: x.page, text: clip(x.text, 80) }] : [];
    }),
  };
}
/** GET /search/photos?q= */
export async function searchPhotos(c: Ctx): Promise<SearchPhotos> {
  const q = asked(c);
  if (!q) return { items: [] };
  const [mine, close] = await Promise.all([myFolders(c), c.settings("search").then((set) => quiet(nearest(c, q, set, ["edm", "photo"])))]);
  return { items: close.flatMap((x) => {
    const hit = findShot(mine, x.id);
    return hit ? [shotOf(hit.f, hit.s)] : [];
  }).slice(0, 60) };
}
/** POST /admin/search/try { q, set }：後台調門檻時，用還沒發布的設定試找一次。 */
export async function trySearch(c: Ctx): Promise<SearchTry> {
  const body = await c.body<{ q?: unknown; set?: unknown }>();
  const q = dropFillers(clip((typeof body.q === "string" ? body.q : "").normalize("NFKC").trim(), 60));
  const words = wordsOf(q);
  if (!words.length) return fail(400, "empty", "先打要找的字");
  const set = cleanSearch(body.set ?? (await c.settings("search")));
  const [g, groups] = await Promise.all([c.gate(), wordGroups(c)]);
  const see = await seeing(c, g, set);
  const found = search((await docsOf(c, (code) => g.rankName(code))).filter(see), words, groups, set);
  const why = !set.semanticEnabled ? "「照意思找」關著" : [...q].length < 2 ? "照意思找至少要兩個字" : "";
  const near = why ? [] : await closest(c, q, set, 20).catch((e) => (e instanceof Error ? e.message : String(e)));
  return {
    q, how: found.hits.length ? found.how : "none", total: found.hits.length,
    hits: found.hits.slice(0, 10).map(({ d }) => ({ kind: d.kind, title: titleOf(d) })),
    near: typeof near === "string" ? [] : near.map((x) => ({ kind: x.kind, title: clip(x.txt, 60), score: Math.round(x.score * 100) / 100, pass: x.pass })),
    note: why || (typeof near === "string" ? near : near.length ? "" : "還沒準備好，每 10 分鐘會補一批"),
  };
}
