/**
 * 短影音成效（杜杜龍 2026-12-22）：資料庫只存「每天、每支、每種身分的次數」，排行、比例、建議都在這裡算（純計算）。
 * 規則見 docs/old-rules/reels-recommend.md「短影音成效」。
 */
import { KIND_LABEL, KINDS, type MemberKind } from "./member.ts";
import { type TopicDoc, type TopicItem, maxOf, planOf, topicOf } from "./topics.ts";

/** 統計用的身分：訪客另外算；super＝超級管理員自己滑的，平常不算進來。 */
export type StatWho = MemberKind | "guest" | "super";
export const STAT_WHO: { key: StatWho; label: string }[] = [
  { key: "outsider", label: KIND_LABEL.outsider },
  { key: "guest", label: "還沒登入的人" },
  { key: "consumer", label: KIND_LABEL.consumer },
  { key: "partner", label: KIND_LABEL.partner },
  { key: "super", label: "管理員自己" },
];
export const STAT_DAYS = [7, 30, 90, 0] as const;
export type StatDays = (typeof STAT_DAYS)[number];
/** 幾秒內滑走算「沒興趣」；少於幾次就不下結論。 */
export const SKIP_SEC = 3;
const MIN_GROUP = 20;

/** shows 滑到幾次、skips 3 秒內滑走、s10／s30 看超過 10／30 秒但沒看完、fulls 看完一整段、agains 看兩輪以上、secs 總秒數、opens 按看完整版、likes 按讚（收回扣掉）、views 播滿 3 秒。 */
export const REEL_NUMS = ["shows", "skips", "s10", "s30", "fulls", "agains", "secs", "opens", "likes", "views"] as const;
export type ReelNums = Record<(typeof REEL_NUMS)[number], number>;
export const zeroNums = (): ReelNums => Object.fromEntries(REEL_NUMS.map((k) => [k, 0])) as ReelNums;
export function addNums(a: ReelNums, b: Partial<ReelNums>): ReelNums {
  for (const k of REEL_NUMS) a[k] += b[k] ?? 0;
  return a;
}
/** 停在畫面上幾秒、播了幾秒 → 次數。len＝這一段多長。 */
export const shownNums = (sec: number): Partial<ReelNums> => ({ shows: 1, skips: Number(sec < SKIP_SEC) });
export function playedNums(sec: number, len: number): Partial<ReelNums> {
  const full = sec >= 0.9 * len;
  return { secs: sec, s10: Number(sec >= 10 && !full), s30: Number(sec >= 30 && !full), fulls: Number(full), agains: Number(sec >= 1.9 * len) };
}

/** 「幾秒開始播」分哪幾種裝置（iPhone 的瀏覽器限制最多，要分開看；杜杜龍 2026-12-23）。 */
export const REEL_PLATS = ["iphone", "android", "ipad", "other"] as const;
export type ReelPlat = (typeof REEL_PLATS)[number];
export const PLAT_LABEL: Record<ReelPlat, string> = { iphone: "iPhone", android: "安卓", ipad: "iPad", other: "電腦" };
/** 新的 iPad 自稱 Mac，伺服器分不出來，算在電腦。 */
export const platOf = (ua: string): ReelPlat => (/iPhone|iPod/i.test(ua) ? "iphone" : /iPad/i.test(ua) ? "ipad" : /Android/i.test(ua) ? "android" : "other");
/** n 開始播的次數、secs 總共等了幾秒、b1～b8 在 1／2／4／8 秒內（不重疊）、fails 等超過 3 秒沒等到就滑走、或影片壞掉。 */
export const START_NUMS = ["n", "secs", "b1", "b2", "b4", "b8", "fails"] as const;
export type StartNums = Record<(typeof START_NUMS)[number], number>;
export const zeroStart = (): StartNums => Object.fromEntries(START_NUMS.map((k) => [k, 0])) as StartNums;
/** 等了幾秒開始播；null＝沒等到。放著很久才動的不要把平均拉歪，最多算 60 秒。 */
export function startNums(sec: number | null): StartNums {
  if (sec === null) return { ...zeroStart(), fails: 1 };
  const s = Math.min(60, Math.max(0, sec));
  const within = (lo: number, hi: number) => Number(s > lo && s <= hi);
  return { n: 1, secs: s, b1: within(-1, 1), b2: within(1, 2), b4: within(2, 4), b8: within(4, 8), fails: 0 };
}
export const addStart = (a: StartNums, b: StartNums): StartNums => {
  for (const k of START_NUMS) a[k] += b[k];
  return a;
};

/** 順不順（每一版各算各的）：half 半秒內就動、slow 等超過 1.2 秒才動、fails 等不到就滑走。 */
export const SMOOTH_NUMS = ["n", "secs", "half", "slow", "fails"] as const;
export type SmoothNums = Record<(typeof SMOOTH_NUMS)[number], number>;
export const zeroSmooth = (): SmoothNums => ({ n: 0, secs: 0, half: 0, slow: 0, fails: 0 });
export function addSmooth(a: SmoothNums, b: SmoothNums): SmoothNums {
  for (const k of SMOOTH_NUMS) a[k] += b[k];
  return a;
}
/** 等了幾秒；null＝沒等到。 */
export const smoothNums = (sec: number | null): SmoothNums => (sec === null ? { ...zeroSmooth(), fails: 1 } : { n: 1, secs: Math.min(60, Math.max(0, sec)), half: Number(sec <= 0.5), slow: Number(sec > 1.2), fails: 0 });
export type SmoothRow = SmoothNums & { sha: string; plat: ReelPlat; first: number; since: string };
/** 一版的成績（往下滑、往回滑的，不算剛打開的第一支）。half、slow＝每 100 次有幾次；bad＝比前一版明顯變慢。 */
export type SmoothLine = { sha: string; note: string; since: string; n: number; half: number; slow: number; first: number | null; bad: boolean };
/** 至少滑幾次才拿來比。 */
const SMOOTH_MIN = 100;
/** 每一版一行，新的在前；note 找不到就空著。 */
export function smoothLines(all: readonly SmoothRow[], notes: Readonly<Record<string, string>>, plat: ReelPlat | "all"): SmoothLine[] {
  const by = new Map<string, { since: string; next: SmoothNums; first: SmoothNums }>();
  for (const r of all) {
    if (plat !== "all" && r.plat !== plat) continue;
    const x = by.get(r.sha) ?? { since: r.since, next: zeroSmooth(), first: zeroSmooth() };
    if (r.since < x.since) x.since = r.since;
    addSmooth(r.first ? x.first : x.next, r);
    by.set(r.sha, x);
  }
  const lines = [...by]
    .sort(([, a], [, b]) => a.since.localeCompare(b.since))
    .map(([sha, x]): SmoothLine => ({ sha, note: notes[sha] ?? "", since: x.since, n: x.next.n + x.next.fails, half: pct(x.next.half, x.next.n + x.next.fails), slow: pct(x.next.slow + x.next.fails, x.next.n + x.next.fails), first: x.first.n ? Math.round((x.first.secs / x.first.n) * 10) / 10 : null, bad: false }));
  let was: SmoothLine | null = null;
  for (const x of lines) {
    if (x.n < SMOOTH_MIN) continue;
    x.bad = !!was && x.slow >= was.slow + 4 && x.slow >= was.slow * 1.5;
    if (!x.bad) was = x; // 變慢的那一版不拿來當標準，下一版要和變慢以前的比
  }
  return lines.reverse();
}

/** 一支影片；clip＝開場短影音；off＝現在已經不會出現（調成不要出現、下架），以前的次數照算。 */
export type StatVideo = TopicItem & { title: string; course: string; path: string; pic: string | null; clip?: boolean; off?: boolean };
export type StatRow = { id: string; who: StatWho } & ReelNums;
export type ReelStats = {
  rows: StatRow[];
  daily: { day: string; who: StatWho; shows: number; skips: number; fulls: number }[];
  hours: { hour: number; who: StatWho; shows: number }[];
  starts: ({ id: string; plat: ReelPlat; first: boolean } & StartNums)[];
  videos: StatVideo[];
  doc: TopicDoc;
  /** 標籤 → 名字（品牌、系列、分類、關鍵字）。 */
  names: Record<string, string>;
  /** 按過「先不要」、30 天內不再出現的建議。 */
  no: string[];
};
export type StatLine = { video: StatVideo; n: ReelNums };
/** 每 100 次滑到，有幾次這樣（%）。 */
export const rateOf = (n: ReelNums, k: keyof ReelNums): number => pct(n[k], n.shows);
export type StatBar = { key: string; name: string; color: string; n: ReelNums; full: number; skip: number };
export type StatTip = { key: string; who: MemberKind; group: string; name: string; from: number; to: number; why: string; less: boolean };
export type StatStart = { plat: ReelPlat; /** 剛打開的第一支、滑到下一支。 */ first: StartNums; next: StartNums; slowest: { video: StatVideo; sec: number; n: number; fails: number }[] };
/** 排行的六種看法；「最常滑走」是杜杜龍指定的，永遠排第一個。pct＝用比例排，不然用次數排。 */
export const RANKS = [
  { key: "skip", num: "skips", pct: true, label: "最常滑走", hint: "出現了，但不到 3 秒就被滑掉" },
  { key: "full", num: "fulls", pct: true, label: "最多人看完", hint: "這一段看到九成以上" },
  { key: "again", num: "agains", pct: true, label: "最常重看", hint: "看完又再看一輪" },
  { key: "open", num: "opens", pct: true, label: "最常點看完整版", hint: "看了短的，還想看完整的" },
  { key: "like", num: "likes", pct: false, label: "最多讚", hint: "這段時間按讚的次數" },
  { key: "show", num: "shows", pct: false, label: "滑到最多次", hint: "最常出現在大家眼前" },
] as const;
export type RankKey = (typeof RANKS)[number]["key"];
export type StatView = {
  total: ReelNums;
  /** 各色、各標籤：看完的比例高的在前。 */
  bars: StatBar[];
  tags: StatBar[];
  /** 六種排行（用比例排的，至少滑到 5 次才算）。 */
  ranks: Record<RankKey, StatLine[]>;
  /** 滑到第幾秒走。 */
  leave: { label: string; n: number }[];
  daily: { day: string; shows: number; skips: number; fulls: number }[];
  hours: number[];
  /** 設定和實際（只有選一種身分才有意義）。 */
  mix: { id: string; name: string; color: string; want: number; got: number }[] | null;
  tip: StatTip | null;
  starts: StatStart[];
  /** 從來沒有出現過的有幾支。 */
  never: number;
};
/** 後台成效頁：GET /admin/reels-stats。 */
export type ReelStatsPage = StatView & { /** 每一版順不順，和版本的說明。 */ smooth: { rows: SmoothRow[]; notes: Record<string, string> }; /** 從哪一天開始有紀錄。 */ since: string | null; /** 單獨調過的影片 → 幾倍（0＝不要出現、0.5＝少出現）。 */ tune: Record<string, number> };
const pct = (a: number, b: number): number => (b > 0 ? Math.round((a / b) * 100) : 0);
const TOP = 30;
/** 現在還會出現的教材影片：比例、建議只看這些。 */
const live = (v: StatVideo): boolean => !v.clip && !v.off;

export function statView(s: ReelStats, who: StatWho | "all", withSelf: boolean): StatView {
  const ok = whoOk(who, withSelf);
  const at = new Map(s.videos.map((v) => [v.id, v]));
  const per = new Map<string, ReelNums>();
  for (const r of s.rows) if (ok(r.who) && at.has(r.id)) per.set(r.id, addNums(per.get(r.id) ?? zeroNums(), r));
  const total = zeroNums();
  const groups = new Map<string, StatBar>();
  const tags = new Map<string, StatBar>();
  const put = (m: Map<string, StatBar>, key: string, name: string, color: string, n: ReelNums) => {
    if (!m.has(key)) m.set(key, { key, name, color, n: zeroNums(), full: 0, skip: 0 });
    addNums(m.get(key)!.n, n);
  };
  for (const [id, n] of per) {
    const v = at.get(id)!;
    addNums(total, n);
    if (v.clip) continue; // 開場短影音是固定放在最前面的，不拿來比各色
    const g = topicOf(s.doc, v.tags);
    put(groups, g.id, g.name, g.color, n);
    for (const t of v.tags) if (s.names[t]) put(tags, t, s.names[t], g.color, n);
  }
  const done = (m: Map<string, StatBar>) => [...m.values()].map((b) => ({ ...b, full: pct(b.n.fulls, b.n.shows), skip: pct(b.n.skips, b.n.shows) })).sort((a, b) => b.full - a.full || a.skip - b.skip);
  const lines = [...per].map(([id, n]): StatLine => ({ video: at.get(id)!, n }));
  const rank = (r: (typeof RANKS)[number]): StatLine[] => {
    const by = (x: StatLine) => (r.pct ? x.n[r.num] / x.n.shows : x.n[r.num]);
    return lines.filter((x) => x.n[r.num] > 0 && (!r.pct || x.n.shows >= 5)).sort((a, b) => by(b) - by(a) || b.n.shows - a.n.shows).slice(0, TOP);
  };
  const kind: MemberKind | null = who === "all" || who === "super" ? null : who === "guest" ? "outsider" : who;
  const seenBy = total.shows - lines.filter((x) => x.video.clip).reduce((n, x) => n + x.n.shows, 0);
  return {
    total,
    bars: done(groups),
    tags: done(tags).filter((b) => b.n.shows >= MIN_GROUP),
    ranks: Object.fromEntries(RANKS.map((r) => [r.key, rank(r)])) as Record<RankKey, StatLine[]>,
    leave: [
      { label: "不到 3 秒", n: total.skips },
      { label: "3～10 秒", n: Math.max(0, total.shows - total.skips - total.s10 - total.fulls) },
      { label: "10～30 秒", n: Math.max(0, total.s10 - total.s30) },
      { label: "30 秒以上", n: total.s30 },
      { label: "看完一整段", n: total.fulls },
    ],
    daily: dailyOf(s, ok),
    hours: s.hours.reduce((out, h) => (ok(h.who) && (out[h.hour]! += h.shows), out), Array<number>(24).fill(0)),
    mix: kind && seenBy >= MIN_GROUP ? planOf(s.doc, kind, s.videos.filter(live)).rows.filter((r) => r.n || groups.has(r.group.id)).map((r) => ({ id: r.group.id, name: r.group.name, color: r.group.color, want: r.n, got: pct(groups.get(r.group.id)?.n.shows ?? 0, seenBy) })) : null,
    tip: tipOf(s, kind ? [kind] : KINDS),
    starts: REEL_PLATS.map((p) => startsOf(s, at, p)).filter((x) => x.first.n + x.first.fails + x.next.n + x.next.fails > 0),
    never: neverOf(s, ok).length,
  };
}
/** 這段時間一次都沒有出現過的（開場短影音不算）。 */
function neverOf(s: ReelStats, ok: (w: StatWho) => boolean): StatVideo[] {
  const seen = new Set(s.rows.filter((r) => ok(r.who) && r.shows > 0).map((r) => r.id));
  return s.videos.filter((v) => live(v) && !seen.has(v.id));
}
export const neverShown = (s: ReelStats, who: StatWho | "all", withSelf: boolean): StatVideo[] => neverOf(s, whoOk(who, withSelf));
const whoOk = (who: StatWho | "all", withSelf: boolean) => (w: StatWho) => (who === "all" ? w !== "super" || withSelf : w === who);
function dailyOf(s: ReelStats, ok: (w: StatWho) => boolean): StatView["daily"] {
  const days = new Map<string, StatView["daily"][number]>();
  for (const d of s.daily) {
    if (!ok(d.who)) continue;
    const x = days.get(d.day) ?? { day: d.day, shows: 0, skips: 0, fulls: 0 };
    days.set(d.day, { day: d.day, shows: x.shows + d.shows, skips: x.skips + d.skips, fulls: x.fulls + d.fulls });
  }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
}
/** 一種裝置幾秒開始播；slowest＝平均超過 2 秒或常常沒等到的前五支（至少三次）。 */
function startsOf(s: ReelStats, at: ReadonlyMap<string, StatVideo>, plat: ReelPlat): StatStart {
  const first = zeroStart();
  const next = zeroStart();
  const per = new Map<string, StartNums>();
  for (const r of s.starts) {
    if (r.plat !== plat) continue;
    addStart(r.first ? first : next, r);
    if (!r.first) per.set(r.id, addStart(per.get(r.id) ?? zeroStart(), r));
  }
  const slowest = [...per].flatMap(([id, x]) => (at.has(id) && x.n + x.fails >= 3 ? [{ video: at.get(id)!, sec: x.n ? Math.round((x.secs / x.n) * 10) / 10 : 99, n: x.n, fails: x.fails }] : []));
  return { plat, first, next, slowest: slowest.filter((x) => x.sec > 2 || x.fails).sort((a, b) => b.fails - a.fails || b.sec - a.sec).slice(0, 5) };
}

/** 建議：某種身分對某一色明顯比自己平均更常滑走→少一點；明顯更常看完→多一點。一次只給最明顯的一個。 */
export function tipOf(s: ReelStats, kinds: readonly MemberKind[]): StatTip | null {
  const videos = s.videos.filter(live);
  const at = new Map(videos.map((v) => [v.id, v]));
  let top: { score: number; tip: StatTip } | null = null;
  for (const who of kinds) {
    const all = zeroNums();
    const groups = new Map<string, ReelNums>();
    for (const r of s.rows) {
      const v = at.get(r.id);
      if (!v || !(r.who === who || (who === "outsider" && r.who === "guest"))) continue;
      const g = topicOf(s.doc, v.tags).id;
      groups.set(g, addNums(groups.get(g) ?? zeroNums(), r));
      addNums(all, r);
    }
    if (all.shows < MIN_GROUP * 3) continue;
    for (const row of planOf(s.doc, who, videos).rows) {
      const n = groups.get(row.group.id);
      if (!n || n.shows < MIN_GROUP || row.n < 4) continue;
      const [skip, full] = [pct(n.skips, n.shows) - pct(all.skips, all.shows), pct(n.fulls, n.shows) - pct(all.fulls, all.shows)];
      const less = skip >= full;
      const score = less ? skip : full;
      if (score < 10) continue;
      const to = less ? Math.round(row.n * 0.6) : Math.min(maxOf(s.doc, who, videos, row.group.id), Math.round(row.n * 1.4));
      const key = `${who}:${row.group.id}:${less ? "less" : "more"}`;
      if (to === row.n || s.no.includes(key) || (top && top.score >= score)) continue;
      const why = less ? `每 100 次有 ${pct(n.skips, n.shows)} 次 3 秒內就滑走，比平均的 ${pct(all.skips, all.shows)} 次多。` : `每 100 次有 ${pct(n.fulls, n.shows)} 次看完一整段，比平均的 ${pct(all.fulls, all.shows)} 次多。`;
      top = { score, tip: { key, who, group: row.group.id, name: row.group.name, from: row.n, to, why, less } };
    }
  }
  return top?.tip ?? null;
}
