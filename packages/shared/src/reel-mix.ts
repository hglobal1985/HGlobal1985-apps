/**
 * 短影音怎麼挑、怎麼排：全部是純計算，後台「試滑看看」和真的短影音用同一份，結果才會一樣。
 * 規則是杜杜龍一條一條定的（docs/old-rules/reels-home.md、reels-recommend.md）：不連續出現同一門課、四大專區輪流、
 * 影片少的系列也常出現、每次打開都不太一樣、看過的先往後排。
 */
import type { ReelRules, ReelTune } from "./settings/watch.ts";
export { REEL_LIMITS, cleanTopicWords, tabsOn, TUNE_LAYERS, TUNE_STEPS, type ReelRules, type ReelTune, type TuneLayer } from "./settings/watch.ts";

/** 短影音的四大專區：寰宇課程、教育中心、安麗資源、安麗品牌（名稱在 gate.ts 的 HEAD_LABEL）。 */
export const REEL_ZONES = ["courses", "centers", "amway", "brands"] as const;
export type ReelZone = (typeof REEL_ZONES)[number];

/** 固定種子的亂數：同一個種子永遠排出同一種順序。 */
export function seeded(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffled<T>(list: readonly T[], rand: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const k = Math.floor(rand() * (i + 1));
    [out[i], out[k]] = [out[k]!, out[i]!];
  }
  return out;
}

/** 一支影片：在哪一門課、哪個系列、哪個專區（有分色的身分＝哪一色）、出現的倍數。 */
export type MixItem = { id: string; course: string; series: string; zone: string; /** 播放頻率的倍數（專區那一層另外算）。 */ w: number; /** 活動或上架的時間（毫秒）。 */ on: number; brands: readonly string[] };

export const tuneOf = (t: ReelTune, layer: keyof ReelTune, id: string): number => (id ? (t[layer][id] ?? 1) : 1);

// ───────────── 這個人喜歡什麼 ─────────────
const DAY = 86_400_000;
const half = (age: number, days: number): number => Math.pow(0.5, Math.max(0, age) / DAY / Math.max(0.1, days));
/** 他和一支影片發生過的事；at＝最近一次。 */
export type Taste = { id: string; at: number; /** 看最久的那一次幾秒。 */ sec?: number; /** 按過看完整版。 */ opened?: boolean; liked?: boolean };
const featsOf = (x: MixItem): string[] => [x.series ? `s:${x.series}` : `c:${x.course}`, `z:${x.zone}`, `c${x.course}`, ...x.brands.map((b) => `b:${b}`)];

/** 對每一個系列、專區、課程、品牌的興趣分數：按讚、看得久加分，直接滑過扣一點，越久以前影響越小。 */
export function interestOf(s: ReelRules, tastes: readonly Taste[], at: ReadonlyMap<string, MixItem>, now: number): Map<string, number> {
  const out = new Map<string, number>();
  for (const t of tastes) {
    const x = at.get(t.id);
    if (!x) continue;
    let w = (t.liked ? s.wLike : 0) + (t.opened ? s.wDwell : 0);
    if (t.sec !== undefined) w += t.sec >= s.dwellSec ? s.wDwell * Math.min(t.sec / Math.max(1, s.fullSec), 1) : t.sec < s.skipSec ? -s.wSkip : 0;
    if (w) for (const f of featsOf(x)) out.set(f, (out.get(f) ?? 0) + w * half(now - t.at, s.halfLifeDays));
  }
  return out;
}
/** 先照分數排一次：興趣、新不新、熱不熱門；每 100 支隨機挑幾支；最近看過的整批排到後面。 */
export function rankOf(s: ReelRules, items: readonly MixItem[], o: { interest: ReadonlyMap<string, number>; pop: ReadonlyMap<string, number>; seen: ReadonlySet<string>; now: number; rand: () => number }): MixItem[] {
  const score = (x: MixItem) =>
    featsOf(x).reduce((n, f) => n + (o.interest.get(f) ?? 0), 0) * s.wPersonal + half(o.now - x.on, s.freshHalfDays) * s.wFresh + Math.log(1 + Math.max(0, o.pop.get(x.id) ?? 0)) * s.wPop;
  const all = items.map((x) => ({ x, n: score(x) })).sort((a, b) => b.n - a.n || b.x.on - a.x.on || (a.x.id < b.x.id ? -1 : 1));
  const line = (rest: MixItem[]): MixItem[] => {
    const out: MixItem[] = [];
    let run = 0;
    const own = (x: MixItem) => x.series || x.course;
    while (rest.length) {
      const last = out.at(-1);
      const ok = (x: MixItem) => !last || own(x) !== own(last) || run < s.maxInARow;
      let i = rest.length > 1 && o.rand() * 100 < s.explorePct ? Math.floor(o.rand() * rest.length) : 0;
      if (!ok(rest[i]!)) {
        const j = rest.findIndex(ok);
        if (j >= 0) i = j;
      }
      const [x] = rest.splice(i, 1);
      run = last && own(x!) === own(last) ? run + 1 : 1;
      out.push(x!);
    }
    return out;
  };
  const list = all.map((r) => r.x);
  return [...line(list.filter((x) => !o.seen.has(x.id))), ...line(list.filter((x) => o.seen.has(x.id)))];
}

// ───────────── 打散 ─────────────
export type SpreadRules = Pick<ReelRules, "mixWindow" | "maxSameCourse" | "maxSameSeries" | "zoneRotate" | "randomPct" | "seriesBalance">;
export type SpreadOptions = {
  seen?: ReadonlySet<string>;
  rand: () => number;
  /** 要排出幾支。 */
  limit: number;
  /** 專區（或顏色）的倍數；沒寫＝1。 */
  zones?: ReadonlyMap<string, number>;
  /** 每 100 支幾支要嚴格照倍數分配（三種身分的分色用）。 */
  exact?: boolean;
};
/**
 * 把排好的順序打散成真的要播的順序：分數和隨機各佔一部分、系列機會平均、專區輪流、連續幾支內同一門課和同一個系列不超過幾支
 * （找不到才放寬：先放寬系列、再放寬課程）。最近看過的，要等沒看過的都放完才出來。
 */
export function spread(ranked: readonly MixItem[], s: SpreadRules, o: SpreadOptions): MixItem[] {
  const zw = (z: string) => o.zones?.get(z) ?? 1;
  const lists = new Map<string, MixItem[]>();
  for (const x of keyed(ranked, s, o, zw)) {
    const z = s.zoneRotate ? x.zone : "";
    if (!lists.has(z)) lists.set(z, []);
    lists.get(z)!.push(x);
  }
  const turns = new Turns([...lists.keys()], (z) => (s.zoneRotate ? zw(z) : 1), o);
  const recent: MixItem[] = [];
  const out: MixItem[] = [];
  while (out.length < o.limit) {
    const live = turns.zones.filter((z) => lists.get(z)!.length);
    if (!live.length) break;
    const order = turns.next(live).filter((z) => lists.get(z)!.length);
    const few = (n: number, same: (x: MixItem) => boolean) => recent.filter(same).length < n;
    const okCourse = (x: MixItem) => few(s.maxSameCourse, (r) => r.course === x.course);
    const okSeries = (x: MixItem) => !x.series || few(s.maxSameSeries, (r) => r.series === x.series);
    const fresh = (x: MixItem) => !o.seen?.has(x.id);
    let zone = order[0]!;
    let at = -1;
    // 嚴格照比例時，輪到哪一區就一定出那一區的；不然先找別區有沒有不重複的。
    for (const ok of [
      (x: MixItem) => fresh(x) && okCourse(x) && okSeries(x),
      (x: MixItem) => fresh(x) && okCourse(x),
      (x: MixItem) => fresh(x) && x.course !== recent.at(-1)?.course,
      (x: MixItem) => okCourse(x) && okSeries(x),
      okCourse,
      () => true,
    ]) {
      for (const z of o.exact ? [zone] : order) if (at < 0 && (at = lists.get(z)!.findIndex(ok)) >= 0) zone = z;
      if (at >= 0) break;
    }
    const [x] = lists.get(zone)!.splice(at, 1);
    out.push(x!);
    recent.push(x!);
    if (recent.length > Math.max(1, s.mixWindow - 1)) recent.shift();
    turns.took(zone, live);
  }
  return out;
}
/** 只有一兩支影片的系列，照這麼多支算機會：不然「每個系列機會一樣」會讓那一支每次打開都出現。 */
const FEW = 6;
/** 每一支算一個先後的分數：排名和亂數照「隨機程度」混合；倍數越大越容易排前面；看過的一律排最後。 */
function keyed(ranked: readonly MixItem[], s: SpreadRules, o: SpreadOptions, zw: (z: string) => number): MixItem[] {
  const bal = Math.min(1, Math.max(0, s.seriesBalance / 100));
  const mixed = Math.min(1, Math.max(0, s.randomPct / 100));
  // 系列機會平均：同一個專區裡，影片少的系列乘上「平均支數 ÷ 自己的支數」。沒有系列的課合成一組，不然會擠掉真的系列。
  const groupOf = (x: MixItem) => `${x.zone}|${x.series}`;
  const size = new Map<string, number>();
  const zone = new Map<string, { n: number; groups: Set<string> }>();
  for (const x of ranked) {
    const g = groupOf(x);
    size.set(g, (size.get(g) ?? 0) + 1);
    const z = zone.get(x.zone) ?? { n: 0, groups: new Set<string>() };
    z.n++;
    z.groups.add(g);
    zone.set(x.zone, z);
  }
  const even = (x: MixItem) => (zone.get(x.zone)!.n / zone.get(x.zone)!.groups.size / Math.max(FEW, size.get(groupOf(x))!)) ** bal;
  const nth = new Map<string, number>();
  return ranked
    .map((x, i) => {
      const g = groupOf(x);
      const k = nth.get(g) ?? 0;
      nth.set(g, k + 1);
      // 開了系列平均，就看它在自己系列裡排第幾：每個系列最推薦的那支都排得到前面。
      const n = size.get(g)!;
      const rank = (1 - bal) * (i / ranked.length) + bal * (n < FEW ? (k + o.rand() * (FEW - n)) / FEW : k / n);
      const w = Math.max(0.01, x.w * even(x) * (s.zoneRotate ? 1 : zw(x.zone)));
      const luck = o.rand() ** (1 / w);
      return { x, k: (o.seen?.has(x.id) ? -10 : 0) + (1 - mixed) * (1 - rank) + mixed * luck };
    })
    .sort((a, b) => b.k - a.k)
    .map((r) => r.x);
}
/** 輪到哪一區：每輪各區加上自己的倍數，累積最多的先出、出了就扣掉總和；倍數都一樣就是照順序輪流。 */
class Turns {
  readonly zones: string[];
  private readonly credit = new Map<string, number>();
  private readonly w: (z: string) => number;
  private from: number;
  constructor(zones: string[], w: (z: string) => number, o: SpreadOptions) {
    const at = (z: string) => ((REEL_ZONES as readonly string[]).indexOf(z) + 99) % 99;
    this.zones = zones.sort((a, b) => at(a) - at(b));
    this.w = w;
    this.from = Math.floor(o.rand() * zones.length);
    // 嚴格照比例：先空轉隨機幾輪再開始，不然每次打開第一支都是最多的那一色。
    if (o.exact) for (let k = Math.floor(o.rand() * 100); k > 0; k--) this.took(this.next(zones)[0]!, zones);
  }
  next(live: string[]): string[] {
    for (const z of live) this.credit.set(z, (this.credit.get(z) ?? 0) + this.w(z));
    const n = this.zones.length;
    const turn = (z: string) => (this.zones.indexOf(z) - this.from + n) % n;
    return [...this.zones].sort((a, b) => (this.credit.get(b) ?? 0) - (this.credit.get(a) ?? 0) || turn(a) - turn(b));
  }
  took(zone: string, live: string[]): void {
    this.credit.set(zone, (this.credit.get(zone) ?? 0) - live.reduce((n, z) => n + this.w(z), 0));
    this.from = (this.zones.indexOf(zone) + 1) % this.zones.length;
  }
}

/**
 * 平常（沒有任何身分設定）每 100 支，每一支會出現幾次：模擬 24 輪平均。後台「三種身分」頁的格子、各色自動分配的比例都用它。
 * 沒被抽到的也給一點點，新分出來的一色才不會是 0。
 */
export function naturalOf(items: readonly MixItem[], s: SpreadRules, zones: ReadonlyMap<string, number>): Map<string, number> {
  const RUNS = 24;
  const n = new Map<string, number>();
  for (let k = 0; k < RUNS; k++) {
    const r = seeded(k * 7919 + 1);
    const list = items.map((x) => ({ x, r: r() })).sort((a, b) => a.r - b.r).map((y) => y.x);
    const got = spread(list, s, { rand: seeded(k * 104729 + 7), limit: 100, zones });
    for (const x of got) n.set(x.id, (n.get(x.id) ?? 0) + 100 / got.length / RUNS);
  }
  return new Map(items.map((x) => [x.id, Math.max(0.002, n.get(x.id) ?? 0)]));
}
