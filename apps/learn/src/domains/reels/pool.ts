/**
 * 短影音會挑的影片，和它們平常多常出現：全部從記憶體裡的目錄算，不花資料庫。
 * 這裡不管誰看得到（每個人不一樣，挑的時候再用 gate 濾）。
 */
import { type MemberKind, type MixItem, type ReelTune, type ReelZone, type TopicDoc, type TopicItem, type Viewer, blockedBy, hasRules, naturalOf, planOf, topicOf, tuneOf } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { ranksOf } from "../../kernel/org.ts";
import { CourseGate, lessonTags, reachOf } from "../catalog/access.ts";
import type { Catalog, Course, Lesson } from "../catalog/types.ts";
import { hashOf } from "./pass.ts";

/** 一支候選影片。w＝播放頻率的倍數（專區那一層另外算）；tags＝品牌、分類、系列、關鍵字。 */
export type Choice = MixItem & { l: Lesson; c: Course; zone: ReelZone; tags: string[] };
export type Pool = {
  list: Choice[];
  at: Map<string, Choice>;
  /** 專區的倍數。 */
  zones: Map<string, number>;
  /** 內容或播放頻率改過就不一樣：以前給出去的清單位置不能再用。 */
  mark: string;
};

/**
 * 在哪一個專區：安麗官方資源、安麗品牌館看課程放在哪一列；其他的看主辦單位，教育中心主辦＝寰宇教育中心，總部和沒寫的＝寰宇課程。
 * （以前只要有主辦單位就算教育中心，安麗公司的 24 門都被算進去，「安麗官方資源」那一區永遠是空的。）
 */
export const zoneOf = (c: Course): ReelZone => (c.head !== "courses" ? c.head : c.hosts.some((h) => h.unit && h.unit !== "hq") ? "centers" : "courses");
/** 可以短播的影片：有畫面、還在、不是整堂的完整版（太長）。 */
export const isReel = (l: Lesson): boolean => !!l.media && !l.media.dead && !l.isFull && (l.media.type === "youtube" || l.media.type === "mux" || (l.media.type === "gj" && !!l.media.hls));
const isOpen = (c: Course): boolean => c.status === "published" && c.scope !== "link_login" && c.scope !== "link_guest";
/** 日期：教材自己的＞課程的＞上架那天。 */
export const dayOf = (l: Lesson): string => l.on ?? l.course.starts ?? l.course.createdAt.slice(0, 10);

const kept = new WeakMap<Catalog, { tune: ReelTune; words: Words; pool: Pool }>();
export async function poolOf(b: Base): Promise<Pool> {
  const [cat, tune, words] = await Promise.all([b.catalog(), b.settings("reel_tune"), wordsOf()]);
  const had = kept.get(cat);
  if (had?.tune === tune && had.words === words) return had.pool;
  const pool = build(cat, tune, words);
  kept.set(cat, { tune, words, pool });
  return pool;
}
function build(cat: Catalog, tune: ReelTune, words: Words): Pool {
  const list: Choice[] = [];
  for (const c of cat.list) {
    if (!isOpen(c)) continue;
    const zone = zoneOf(c);
    const mine = tuneOf(tune, "zone", zone) > 0 ? tuneOf(tune, "series", c.series?.id ?? "") * tuneOf(tune, "course", c.id) : 0;
    if (mine <= 0) continue;
    for (const l of c.lessons) {
      const w = mine * tuneOf(tune, "block", l.block?.id ?? "") * tuneOf(tune, "lesson", l.id);
      if (w <= 0 || !isReel(l)) continue;
      list.push({ id: l.id, course: c.id, series: c.series?.id ?? "", zone, w, on: Date.parse(dayOf(l)) || 0, brands: c.brands.map((x) => x.id), l, c, tags: [...lessonTags(l), ...(words[l.play] ?? []).map((k) => `kw:${k}`)] });
    }
  }
  const zones = new Map(["courses", "centers", "amway", "brands"].map((z) => [z, tuneOf(tune, "zone", z)]));
  return { list, at: new Map(list.map((x) => [x.id, x])), zones, mark: hashOf(list.map((x) => x.id).join()).toString(36) };
}

/** AI 從逐字稿讀出來的關鍵字：播放編號 → 詞。「4 編」把詞庫的資料表做好以後，從這裡接上就會生效。 */
type Words = Record<string, readonly string[]>;
const NO_WORDS: Words = {};
const wordsOf = async (): Promise<Words> => NO_WORDS;

/**
 * 平常（沒有身分設定）每 100 支，每一支影片出現幾次。後台「三種身分」頁的格子讀它，真的推薦也讀它，兩邊才會一致。
 * 要模擬很多輪，所以存起來，內容或設定改過才在背後重算。
 */
export async function usualOf(b: Base): Promise<Record<string, number>> {
  return b.snapshot("reels-usual", ["catalog", "settings"], async () => {
    const [pool, s] = await Promise.all([poolOf(b), b.settings("reels")]);
    return Object.fromEntries([...naturalOf(pool.list, s, pool.zones)].map(([id, n]) => [id, Math.round(n * 1e4) / 1e4]));
  });
}

/** 依身分分色：每一色每 100 支幾支、這位可以看到的影片。沒有任何設定＝null（照原本的四大專區輪流）。 */
export type Shares = { list: MixItem[]; zones: Map<string, number> };
export async function sharesOf(b: Base, list: readonly Choice[], doc: TopicDoc, kind: MemberKind): Promise<Shares | null> {
  if (!hasRules(doc, kind)) return null;
  const [usual, pool] = await Promise.all([usualOf(b), poolOf(b)]);
  const all: TopicItem[] = pool.list.map((x) => ({ id: x.id, tags: x.tags, w: usual[x.id] ?? 0.002 }));
  const zones = new Map(planOf(doc, kind, all, false).rows.filter((r) => r.n > 0).map((r) => [r.group.id, r.n]));
  const mine = list.flatMap((x) => {
    const g = topicOf(doc, x.tags).id;
    return zones.has(g) && !blockedBy(doc, kind, x.tags) ? [{ ...x, zone: g, w: x.w * (pool.zones.get(x.zone) ?? 1) }] : [];
  });
  // 全部被擋掉（設定錯了）：照原本的，不要讓人看到空白。
  return mine.length ? { list: mine, zones } : null;
}

/** 只知道身分、不是某一個人的時候，哪些影片可以推給他（每月報告、熱門）。 */
export async function kindChoices(b: Base, kind: MemberKind): Promise<Choice[]> {
  const [pool, cat, audience, topics, ranks] = await Promise.all([poolOf(b), b.catalog(), b.settings("audience"), b.settings("topics"), ranksOf(b)]);
  const none = new Set<string>();
  const g = new CourseGate({ viewer: { kind } as Viewer, reach: reachOf(cat, null, b.now), cat, audience, topics, ranks, enrolled: none, pending: none, started: none });
  const had = new Set<string>();
  return pool.list.filter((x) => !had.has(x.l.play) && g.reel(x.l) && !!had.add(x.l.play));
}
