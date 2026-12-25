/**
 * 「三種身分看得到什麼」後台頁的計算（杜杜龍 2026-12-25：五塊＋短影音多推什麼放在同一頁）。
 * 全部是純計算：畫面邊改邊算「看得到幾堂、會多幾堂少幾堂」，儲存時伺服器用同一份再算一次，不會對不上。
 * 誰看得到的規則本身在 gate.ts，短影音的比例在 topics.ts，這裡不可以另外寫一套。
 */
import type { Pic } from "./content.ts";
import { type Audience, type AudienceRule, type CourseHead, type GateCourse, type GateLesson, HEADS, HEAD_LABEL, VIEW_SCOPE_LABEL, type ViewScope, audienceAllows, gate, reelAllows } from "./gate.ts";
import { KINDS, KIND_LABEL, type MemberKind, type Viewer } from "./member.ts";
import { type TopicDoc, type TopicItem, type TopicPlan, allTopics, blockedBy, planOf, topicOf, topicsOf } from "./topics.ts";

/** 一堂上架的課（私密連結的不在這裡：它不會出現在任何清單）。 */
export type BookCourse = {
  id: string;
  title: string;
  head: CourseHead;
  series: string | null;
  brands: string[];
  /** 標籤：brand:編號、cat:名稱、series:編號、kw:詞。 */
  tags: string[];
  scope: ViewScope;
  /** 幾筆教材。 */
  n: number;
  pic: Pic | null;
};
export type BookLesson = {
  id: string;
  /** 在 courses 的第幾堂。 */
  c: number;
  title: string;
  block: string | null;
  /** 區塊自己掛的品牌。 */
  brands: string[];
  /** 自己的標籤（課程的也算它的，不重複寫）。 */
  tags: string[];
  /** 平常每 100 支短影音會出現幾支（小數）；0＝不是短影音會推的。 */
  w: number;
};
export type BookBlock = { id: string; c: number; title: string };
/** 一張系列卡或品牌卡。key＝`series:編號`、`brand:編號`。 */
export type BookBand = { key: string; title: string; head: CourseHead; /** 裡面有幾堂。 */ n: number };
export type BookTag = { key: string; label: string; /** 幾支影片有這個標籤。 */ n: number };
export type AudienceBook = { courses: BookCourse[]; lessons: BookLesson[]; blocks: BookBlock[]; bands: BookBand[]; tags: BookTag[] };
/** 這一頁要決定的兩份設定。 */
export type AudienceDoc = { audience: Audience; topics: TopicDoc };

/** 一種身分的代表：事業經營者＝有中心、獎銜最高的夥伴（獎銜不夠的課照樣看得到，只是鎖著）；其他兩種＝登入的一般會員。 */
const typical = (kind: MemberKind): Viewer =>
  ({ kind, rankLevel: kind === "partner" ? 999 : 0, center: kind === "partner" ? { id: "*", name: "" } : null, roles: [], unsure: false, founder: false }) as unknown as Viewer;
const WHO: Record<MemberKind, Viewer> = { partner: typical("partner"), consumer: typical("consumer"), outsider: typical("outsider") };

type Shape = { courses: GateCourse[]; inside: Set<string>[]; lessons: GateLesson[]; tags: string[][] };
const shapes = new WeakMap<AudienceBook, WeakMap<TopicDoc["groups"], Shape>>();
/** 換成判斷規則看得懂的樣子；同一份目錄＋同一份分色只算一次。 */
function shapeOf(book: AudienceBook, topics: TopicDoc): Shape {
  let by = shapes.get(book);
  if (!by) shapes.set(book, (by = new WeakMap()));
  const had = by.get(topics.groups);
  if (had) return had;
  const inside = book.courses.map(() => new Set<string>());
  for (const b of book.blocks) inside[b.c]!.add(`block:${b.id}`);
  const tags = book.lessons.map((l) => {
    inside[l.c]!.add(`lesson:${l.id}`);
    return l.tags.length ? [...new Set([...book.courses[l.c]!.tags, ...l.tags])] : book.courses[l.c]!.tags;
  });
  const out: Shape = {
    inside,
    tags,
    courses: book.courses.map((c) => ({ id: c.id, status: "published", head: c.head, series: c.series, brands: c.brands, topics: topicsOf(topics, c.tags), scope: c.scope, minLevel: 0, minRankName: null, presidentOk: false, needsEnroll: false, paid: false })),
    lessons: book.lessons.map((l, i) => ({ id: l.id, blockId: l.block, brands: l.brands, topics: topicsOf(topics, tags[i]!) })),
  };
  by.set(topics.groups, out);
  return out;
}

/** 這種身分在清單、搜尋看得到哪幾堂（第幾堂的號碼）。 */
export function seenBy(book: AudienceBook, d: AudienceDoc, kind: MemberKind): Set<number> {
  const s = shapeOf(book, d.topics);
  const out = new Set<number>();
  s.courses.forEach((c, i) => gate(WHO[kind], c, null, {}, d.audience, s.inside[i]!).see && out.add(i));
  return out;
}
/** 短影音可以抽的影片：這種身分看得到的課裡的（看不到的課，影片也不會推給他）。 */
export function reelItems(book: AudienceBook, d: AudienceDoc, kind: MemberKind): (TopicItem & { i: number })[] {
  const s = shapeOf(book, d.topics);
  const out: (TopicItem & { i: number })[] = [];
  book.lessons.forEach((l, i) => {
    if (l.w > 0 && reelAllows(kind, s.courses[l.c]!, s.lessons[i]!, d.audience)) out.push({ id: l.id, tags: s.tags[i]!, w: l.w, i });
  });
  return out;
}
/** 這一堂為什麼看不到（給後台看的一句話）；看得到＝空字串。 */
export function whyHidden(book: AudienceBook, d: AudienceDoc, kind: MemberKind, i: number): string {
  const s = shapeOf(book, d.topics);
  const c = s.courses[i]!;
  const r = d.audience[kind];
  if (gate(WHO[kind], c, null, {}, d.audience, s.inside[i]!).see) return "";
  if (r.deny.includes(`course:${c.id}`)) return "放在「排除」裡";
  if (audienceAllows(kind, c, null, d.audience)) return `這一堂自己設定只給「${VIEW_SCOPE_LABEL[c.scope]}」看`;
  if (!r.heads[c.head]) return `最上面那一列「${HEAD_LABEL[c.head]}」沒有開`;
  const off = c.topics.find((t) => r.topics[t] === false);
  if (off) return `內容種類「${d.topics.groups.find((g) => g.id === off)?.name ?? ""}」沒有開`;
  const keys = c.head === "brands" && c.brands.length ? c.brands.map((b) => `brand:${b}`) : [`series:${c.series}`, ...c.brands.map((b) => `brand:${b}`)];
  const name = book.bands.find((b) => keys.includes(b.key))?.title;
  return name ? `「${name}」這張卡沒有開` : "所屬的卡片沒有開";
}
/** 每一種內容有幾支短影音影片（同時符合好幾種的都算）。 */
export function topicVideos(book: AudienceBook, topics: TopicDoc): Map<string, number> {
  const s = shapeOf(book, topics);
  const out = new Map<string, number>();
  book.lessons.forEach((l, i) => {
    if (l.w > 0) for (const t of topicsOf(topics, s.tags[i]!)) out.set(t, (out.get(t) ?? 0) + 1);
  });
  return out;
}
export type KindCount = { /** 看得到幾堂。 */ courses: number; /** 短影音有幾支可以推。 */ videos: number };
export const countKinds = (book: AudienceBook, d: AudienceDoc): Record<MemberKind, KindCount> =>
  Object.fromEntries(KINDS.map((k) => [k, { courses: seenBy(book, d, k).size, videos: reelItems(book, d, k).filter((x) => !blockedBy(d.topics, k, x.tags)).length }])) as Record<MemberKind, KindCount>;

/** 改了以後，每一種身分多看得到哪幾堂、少看得到哪幾堂（第幾堂的號碼）。 */
export type Impact = Record<MemberKind, { more: number[]; less: number[] }>;
export function impactOf(book: AudienceBook, from: AudienceDoc, to: AudienceDoc): Impact {
  return Object.fromEntries(
    KINDS.map((k) => {
      const a = seenBy(book, from, k);
      const b = seenBy(book, to, k);
      return [k, { more: [...b].filter((i) => !a.has(i)), less: [...a].filter((i) => !b.has(i)) }];
    }),
  ) as Impact;
}
/** 一共影響幾堂（同一堂對兩種身分都有影響只算一次）。 */
export const impactCount = (x: Impact): number => new Set(KINDS.flatMap((k) => [...x[k].more, ...x[k].less])).size;

/** 100 支的組成：只從看得到的課裡抽。 */
export const reelPlan = (book: AudienceBook, d: AudienceDoc, kind: MemberKind): TopicPlan => planOf(d.topics, kind, reelItems(book, d, kind));
/** 這一色現在是 0 支：說得出原因（畫面變灰、下面寫一句）。有支數就回空字串。 */
export function whyNone(book: AudienceBook, d: AudienceDoc, kind: MemberKind, topic: string): string {
  const row = reelPlan(book, d, kind).rows.find((r) => r.group.id === topic);
  if (!row || row.n > 0) return "";
  const s = shapeOf(book, d.topics);
  const g = allTopics(d.topics).find((x) => x.id === topic);
  const all = book.lessons.filter((l, i) => l.w > 0 && topicOf(d.topics, s.tags[i]!) === g).length;
  if (!all) return "目前沒有影片屬於這一類";
  if (row.off) return "已經設成不出現";
  if (d.audience[kind].topics[topic] === false) return "上面「內容種類」把這一類關掉了";
  if (!row.videos) return `有 ${all} 支影片，但是所屬的課這種身分都看不到`;
  return row.videos && blockedAll(book, d, kind, topic) ? "這一類的影片同時屬於另一個設成不出現的種類" : "其他種類已經佔滿 100 支";
}
const blockedAll = (book: AudienceBook, d: AudienceDoc, kind: MemberKind, topic: string): boolean =>
  reelItems(book, d, kind).filter((x) => topicOf(d.topics, x.tags).id === topic).every((x) => blockedBy(d.topics, kind, x.tags));

/** 試滑看看：照現在的設定抽 n 支（rnd＝0～1 的亂數，測試時換成固定的）。同一門課不會連著出現。 */
export function trySlide(book: AudienceBook, d: AudienceDoc, kind: MemberKind, n: number, rnd: () => number = Math.random): { i: number; topic: string }[] {
  const plan = reelPlan(book, d, kind);
  const pools = new Map<string, { i: number; w: number }[]>();
  for (const x of reelItems(book, d, kind)) {
    if (blockedBy(d.topics, kind, x.tags)) continue;
    const id = topicOf(d.topics, x.tags).id;
    pools.set(id, [...(pools.get(id) ?? []), { i: x.i, w: x.w }]);
  }
  const pick = <T,>(list: T[], w: (x: T) => number): T | undefined => {
    let r = rnd() * list.reduce((a, x) => a + w(x), 0);
    return list.find((x) => (r -= w(x)) < 0) ?? list.at(-1);
  };
  const out: { i: number; topic: string }[] = [];
  while (out.length < n) {
    const row = pick(plan.rows.filter((r) => r.n > 0 && pools.get(r.group.id)?.length), (r) => r.n);
    if (!row) break;
    const pool = pools.get(row.group.id)!;
    const near = new Set(out.slice(-3).map((x) => book.lessons[x.i]!.c));
    const fresh = pool.filter((x) => !near.has(book.lessons[x.i]!.c));
    const got = pick(fresh.length ? fresh : pool, (x) => x.w)!;
    pools.set(row.group.id, pool.filter((x) => x !== got));
    out.push({ i: got.i, topic: row.group.id });
  }
  return out;
}

/** 還沒有人決定過的卡片：這種身分的設定裡沒寫過（事業經營者一律看得到，不用標）。 */
export const isNewBand = (rule: AudienceRule, key: string): boolean => rule.bands[key] === undefined;
/** 這張卡對這種身分開著嗎。 */
export const bandOn = (kind: MemberKind, rule: AudienceRule, key: string): boolean => rule.bands[key] ?? kind === "partner";

/** `course:編號`、`block:編號`、`lesson:編號` → 名字；已經刪掉的回空字串。 */
export function nameOf(book: AudienceBook, key: string): string {
  const id = key.slice(key.indexOf(":") + 1);
  if (key.startsWith("course:")) return book.courses.find((c) => c.id === id)?.title ?? "";
  if (key.startsWith("block:")) return book.blocks.find((b) => b.id === id)?.title ?? "";
  return book.lessons.find((l) => l.id === id)?.title ?? "";
}
/** 照抄另一種身分：看得到什麼、短影音的比例都照抄（只改這一種身分自己）。 */
export const copyKind = (d: AudienceDoc, from: MemberKind, to: MemberKind): AudienceDoc => ({
  audience: { ...d.audience, [to]: structuredClone(d.audience[from]) },
  topics: { ...d.topics, set: { ...d.topics.set, [to]: structuredClone(d.topics.set[from]) } },
});

/** 改了什麼（修改紀錄、儲存前的一句話）：最多寫三項。沒有改＝空字串。 */
export function audienceDiff(book: AudienceBook, from: AudienceDoc, to: AudienceDoc): string {
  const out: string[] = [];
  const topicName = (id: string) => allTopics(to.topics).find((t) => t.id === id)?.name ?? allTopics(from.topics).find((t) => t.id === id)?.name ?? "這一類";
  const band = (key: string) => book.bands.find((b) => b.key === key)?.title ?? "已刪除的卡片";
  for (const k of KINDS) {
    const a = from.audience[k];
    const b = to.audience[k];
    const say = (words: string) => out.push(`${KIND_LABEL[k]}：${words}`);
    const onOff = (on: boolean, name: string) => say(`${on ? "看得到" : "看不到"}「${name}」`);
    for (const h of HEADS) if (a.heads[h] !== b.heads[h]) onOff(b.heads[h], HEAD_LABEL[h]);
    for (const key of new Set([...Object.keys(a.bands), ...Object.keys(b.bands)])) if (bandOn(k, a, key) !== bandOn(k, b, key)) onOff(bandOn(k, b, key), band(key));
    for (const id of new Set([...Object.keys(a.topics), ...Object.keys(b.topics)])) if ((a.topics[id] ?? true) !== (b.topics[id] ?? true)) onOff(b.topics[id] ?? true, topicName(id));
    for (const [list, word] of [["extra", "額外可看"], ["deny", "排除"]] as const) {
      for (const key of b[list]) if (!a[list].includes(key)) say(`${word}加上「${nameOf(book, key) || "一筆內容"}」`);
      for (const key of a[list]) if (!b[list].includes(key)) say(`${word}拿掉「${nameOf(book, key) || "一筆內容"}」`);
    }
  }
  // 短影音：每一種身分看得到的課不一樣，所以用他自己的影片算支數。
  for (const k of KINDS) {
    const was = reelPlan(book, from, k).rows;
    for (const r of reelPlan(book, to, k).rows) {
      if (JSON.stringify(from.topics.set[k][r.group.id] ?? null) === JSON.stringify(to.topics.set[k][r.group.id] ?? null)) continue;
      out.push(`${KIND_LABEL[k]}短影音「${r.group.name}」${was.find((x) => x.group.id === r.group.id)?.n ?? r.base} 支 → ${r.n} 支`);
    }
  }
  const [a, b] = [from, to].map((d) => new Map(d.topics.groups.map((g) => [g.id, g])));
  for (const g of b!.values()) if (!a!.has(g.id)) out.push(`新增一種內容「${g.name}」`);
  for (const g of a!.values()) {
    const now = b!.get(g.id);
    if (!now) out.push(`刪掉內容種類「${g.name}」`);
    else if (now.name !== g.name || JSON.stringify([...now.tags].sort()) !== JSON.stringify([...g.tags].sort())) out.push(`修改內容種類「${now.name}」`);
  }
  if (!out.length && [...a!.keys()].join() !== [...b!.keys()].join()) out.push("調整內容種類的先後順序");
  return out.length > 3 ? `${out.slice(0, 3).join("、")}…等 ${out.length} 項` : out.join("、");
}

/** 後台打開這一頁拿到的。 */
export type AudiencePage = AudienceDoc & { ver: { audience: number; topics: number }; book: AudienceBook };
/** 一次修改紀錄。now＝就是現在這一版。 */
export type SettingChange = { id: string; at: string; by: string; text: string; now: boolean };
