/**
 * 短影音成效（杜杜龍 2026-12-22，規則見 docs/rules/reels-recommend.md「短影音成效」）。
 * 伺服器只給「每天／每支／每種身分的次數」，排行、比例、建議都在這裡算（純計算，前後台共用、測試直接呼叫）。
 */
import { groupOf, maxOf, planOf, REC_WHO, type RecDoc, type RecVideo, type RecWho } from "./reel-rec.ts";

/** 統計用的身分：訪客另外算；adm＝管理員自己滑的（平常不算進來）。 */
export type StatWho = RecWho | "guest" | "adm";
export const STAT_WHO: { key: StatWho; label: string }[] = [
  { key: "non", label: "非安麗會員" },
  { key: "guest", label: "訪客" },
  { key: "con", label: "消費者" },
  { key: "biz", label: "經營者" },
  { key: "adm", label: "管理員自己" },
];
export type StatPeriod = 7 | 30 | 90 | 0;
export const STAT_PERIODS: { key: StatPeriod; label: string }[] = [
  { key: 7, label: "近 7 天" },
  { key: 30, label: "近 30 天" },
  { key: 90, label: "近 90 天" },
  { key: 0, label: "全部時間" },
];
/** 3 秒內滑走。 */
export const SKIP_SEC = 3;
/** 少於這麼多次就不下結論（排行、建議）。 */
export const MIN_VIDEO = 5;
export const MIN_GROUP = 20;

/** 次數：shows 滑到幾次、skips 3 秒內滑走、s10 看超過 10 秒（沒看完）、s30 看超過 30 秒（沒看完）、fulls 看完一整段、agains 看兩輪以上、secs 總秒數、opens 點看完整版、likes 按讚（收回扣掉）。 */
export type StatNums = { shows: number; skips: number; s10: number; s30: number; fulls: number; agains: number; secs: number; opens: number; likes: number };
export const zeroNums = (): StatNums => ({ shows: 0, skips: 0, s10: 0, s30: 0, fulls: 0, agains: 0, secs: 0, opens: 0, likes: 0 });
export const addNums = (a: StatNums, b: StatNums): StatNums => {
  for (const k of Object.keys(a) as (keyof StatNums)[]) a[k] += b[k];
  return a;
};
/** 「幾秒開始播」分哪幾種裝置（iPhone 的瀏覽器限制最多，要分開看；杜杜龍 2026-12-23）。 */
export const REEL_PLATS = ["iphone", "android", "ipad", "other"] as const;
export type ReelPlat = (typeof REEL_PLATS)[number];
export const PLAT_NAME: Record<ReelPlat, string> = { iphone: "iPhone", android: "安卓", ipad: "iPad", other: "電腦" };
/** n 開始播的次數、secs 總共等了幾秒、b1～b8 分別在 1／2／4／8 秒內（不重疊）、fails 等超過 3 秒沒等到就滑走。 */
export type StartNums = { n: number; secs: number; b1: number; b2: number; b4: number; b8: number; fails: number };
const START_KEYS = ["n", "secs", "b1", "b2", "b4", "b8", "fails"] as const;
export type StartRow = { id: string; plat: ReelPlat; first: 0 | 1 } & StartNums;
/** 一種裝置的「幾秒開始播」：next＝滑到下一支、first＝剛打開 App 的第一支、slowest＝平均最慢的幾支（至少 3 次）。 */
export function startView(rows: StartRow[], plat: ReelPlat): { next: StartNums; first: StartNums; slowest: { id: string; avg: number; n: number; fails: number }[] } {
  const zero = (): StartNums => ({ n: 0, secs: 0, b1: 0, b2: 0, b4: 0, b8: 0, fails: 0 });
  const next = zero(), first = zero();
  const per = new Map<string, StartNums>();
  for (const r of rows) {
    if (r.plat !== plat) continue;
    const to = [r.first ? first : next];
    if (!r.first) to.push(per.get(r.id) ?? per.set(r.id, zero()).get(r.id)!);
    for (const t of to) for (const k of START_KEYS) t[k] += r[k];
  }
  const slowest = [...per].filter(([, x]) => x.n + x.fails >= 3).map(([id, x]) => ({ id, avg: x.n ? Math.round((x.secs / x.n) * 10) / 10 : 99, n: x.n, fails: x.fails }));
  return { next, first, slowest: slowest.filter((x) => x.avg > 2 || x.fails).sort((a, b) => b.fails - a.fails || b.avg - a.avg).slice(0, 5) };
}

export type StatVideo = RecVideo & { t: string; c: string; p: string | null };
export type ReelStats = {
  days: StatPeriod;
  rows: ({ id: string; who: StatWho } & StatNums)[];
  daily: { day: string; who: StatWho; shows: number; skips: number; fulls: number }[];
  hours: { hour: number; who: StatWho; shows: number }[];
  /** 幾秒開始播（不分身分）。 */
  starts: StartRow[];
  videos: StatVideo[];
  doc: RecDoc;
  /** 按過「先不要」的建議。 */
  no: string[];
  /** 從哪一天開始有紀錄。 */
  since: string | null;
  /** 品牌標籤的名稱（brand:編號 → 名稱）。 */
  brands: Record<string, string>;
};
export type StatLine = { video: StatVideo; n: StatNums; group: { id: string; name: string; color: string } };
export type StatBar = { key: string; name: string; color: string; n: StatNums; full: number; skip: number };
export type StatTip = { key: string; who: RecWho; group: string; name: string; from: number; to: number; why: string; less: boolean };
export type StatView = {
  total: StatNums;
  bars: StatBar[];
  tags: StatBar[];
  lines: StatLine[];
  never: StatVideo[];
  /** 滑到第幾秒走：不到 3 秒／3～10／10～30／30 秒以上／看完整段。 */
  leave: { label: string; n: number }[];
  daily: { day: string; shows: number; skips: number; fulls: number }[];
  hours: number[];
  /** 設定 vs 實際（只有選單一身分才有意義）。 */
  mix: { id: string; name: string; color: string; want: number; got: number }[] | null;
  best: StatBar | null;
  worst: StatBar | null;
  tip: StatTip | null;
};
export const rate = (a: number, b: number): number => (b > 0 ? Math.round((a / b) * 100) : 0);

/** who＝要看哪些身分（all＝全部，不含管理員自己；withAdm 才加進來）。 */
export function statView(s: ReelStats, who: StatWho | "all", withAdm: boolean, tagLabel: (tag: string) => string): StatView {
  const ok = (w: StatWho) => (who === "all" ? w !== "adm" || withAdm : w === who);
  const at = new Map(s.videos.map((v) => [v.id, v]));
  const per = new Map<string, StatNums>();
  for (const r of s.rows) if (ok(r.who) && at.has(r.id)) per.set(r.id, addNums(per.get(r.id) ?? zeroNums(), r));
  const total = zeroNums();
  const gs = new Map<string, StatBar>();
  const ts = new Map<string, StatBar>();
  const put = (m: Map<string, StatBar>, key: string, name: string, color: string, n: StatNums) => {
    const b = m.get(key) ?? { key, name, color, n: zeroNums(), full: 0, skip: 0 };
    addNums(b.n, n);
    m.set(key, b);
  };
  const lines: StatLine[] = [];
  for (const [id, n] of per) {
    const video = at.get(id)!;
    const g = groupOf(s.doc, video.tags);
    lines.push({ video, n, group: g });
    addNums(total, n);
    put(gs, g.id, g.name, g.color, n);
    for (const t of video.tags) put(ts, t, tagLabel(t), g.color, n);
  }
  const done = (m: Map<string, StatBar>) => [...m.values()].map((b) => ({ ...b, full: rate(b.n.fulls, b.n.shows), skip: rate(b.n.skips, b.n.shows) }));
  const bars = done(gs).sort((a, b) => b.full - a.full || a.skip - b.skip);
  const sure = bars.filter((b) => b.n.shows >= MIN_GROUP);
  const best = sure[0] ?? null;
  const worst = [...sure].sort((a, b) => b.skip - a.skip)[0] ?? null;
  const day = new Map<string, { day: string; shows: number; skips: number; fulls: number }>();
  for (const d of s.daily)
    if (ok(d.who)) {
      const x = day.get(d.day) ?? { day: d.day, shows: 0, skips: 0, fulls: 0 };
      day.set(d.day, { day: d.day, shows: x.shows + d.shows, skips: x.skips + d.skips, fulls: x.fulls + d.fulls });
    }
  const hours = Array.from({ length: 24 }, () => 0);
  for (const h of s.hours) if (ok(h.who)) hours[h.hour]! += h.shows;
  const recWho: RecWho | null = who === "all" || who === "adm" ? null : who === "guest" ? "non" : who;
  const mix = recWho && total.shows >= MIN_GROUP ? planOf(s.doc, recWho, s.videos).rows.filter((r) => r.n || gs.has(r.group.id)).map((r) => ({ id: r.group.id, name: r.group.name, color: r.group.color, want: r.n, got: rate(gs.get(r.group.id)?.n.shows ?? 0, total.shows) })) : null;
  return {
    total,
    bars,
    tags: done(ts).filter((b) => b.n.shows >= MIN_GROUP),
    lines,
    never: s.videos.filter((v) => !per.has(v.id)),
    leave: [
      { label: "不到 3 秒", n: total.skips },
      { label: "3～10 秒", n: Math.max(0, total.shows - total.skips - total.s10 - total.fulls) },
      { label: "10～30 秒", n: Math.max(0, total.s10 - total.s30) },
      { label: "30 秒以上", n: total.s30 },
      { label: "看完一整段", n: total.fulls },
    ],
    daily: [...day.values()].sort((a, b) => a.day.localeCompare(b.day)),
    hours,
    mix,
    best,
    worst: worst && worst !== best && worst.skip > 0 ? worst : null,
    tip: tipOf(s, recWho ? [recWho] : REC_WHO.map((w) => w.key)),
  };
}

/** 建議：某種身分對某一色明顯比自己平均更常滑走→少一點；明顯更常看完→多一點。一次只給最明顯的一個。 */
export function tipOf(s: ReelStats, whos: RecWho[]): StatTip | null {
  const at = new Map(s.videos.map((v) => [v.id, v]));
  let top: { score: number; tip: StatTip } | null = null;
  for (const who of whos) {
    const all = zeroNums();
    const gs = new Map<string, StatNums>();
    for (const r of s.rows) {
      const v = at.get(r.id);
      if (!v || !(r.who === who || (who === "non" && r.who === "guest"))) continue;
      const g = groupOf(s.doc, v.tags).id;
      gs.set(g, addNums(gs.get(g) ?? zeroNums(), r));
      addNums(all, r);
    }
    if (all.shows < MIN_GROUP * 3) continue;
    for (const row of planOf(s.doc, who, s.videos).rows) {
      const n = gs.get(row.group.id);
      if (!n || n.shows < MIN_GROUP || row.n < 4) continue;
      const skip = rate(n.skips, n.shows) - rate(all.skips, all.shows);
      const full = rate(n.fulls, n.shows) - rate(all.fulls, all.shows);
      const less = skip >= full;
      const score = less ? skip : full;
      if (score < 10) continue;
      const to = less ? Math.round(row.n * 0.6) : Math.min(maxOf(s.doc, who, s.videos, row.group.id), Math.round(row.n * 1.4));
      const key = `${who}:${row.group.id}:${less ? "less" : "more"}`;
      if (to === row.n || s.no.includes(key) || (top && top.score >= score)) continue;
      const why = less ? `每 100 次有 ${rate(n.skips, n.shows)} 次 3 秒內就滑走，比平均的 ${rate(all.skips, all.shows)} 次多。` : `每 100 次有 ${rate(n.fulls, n.shows)} 次看完一整段，比平均的 ${rate(all.fulls, all.shows)} 次多。`;
      top = { score, tip: { key, who, group: row.group.id, name: row.group.name, from: row.n, to, why, less } };
    }
  }
  return top?.tip ?? null;
}
