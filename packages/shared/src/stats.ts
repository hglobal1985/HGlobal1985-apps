/**
 * 全站統計（後台「全站統計」）：期間、裝置、從哪裡來、和前一段時間比、長條怎麼分組（純計算，前後端共用）。
 * 資料怎麼記、怎麼算看 apps/learn/src/domains/stats。
 */
import { addDays } from "./time.ts";

export const PERIODS = [1, 7, 30, 90] as const;
export type Period = (typeof PERIODS)[number];
export const periodText = (d: number): string => (d === 1 ? "今天" : `最近 ${d} 天`);
/** 拿來比的那一段：昨天、前 7 天。 */
export const beforeText = (d: number): string => (d === 1 ? "昨天" : `前 ${d} 天`);

export const DEVICES = ["iphone", "android", "ipad", "tablet", "computer"] as const;
export type Device = (typeof DEVICES)[number];
export const DEVICE_LABEL: Record<Device, string> = { iphone: "iPhone", android: "安卓手機", ipad: "iPad", tablet: "安卓平板", computer: "電腦" };
/**
 * 裝置特徵：螢幕短邊x長邊@像素比:系統:類型，例如 820x1180@2:ios:tablet。同一款裝置都一樣，看不出是誰。
 * 寫法照舊網站的，不可以改：杜杜龍登記過的裝置才對得上。
 */
export const isFp = (v: unknown): v is string => typeof v === "string" && /^\d{3,4}x\d{3,4}@\d(\.\d{1,2})?:(ios|android|other):(mobile|tablet|desktop)$/.test(v);
export function deviceOf(fp: string): Device {
  const [, os, kind] = fp.split(":");
  if (kind === "desktop") return "computer";
  if (os === "ios") return kind === "tablet" ? "ipad" : "iphone";
  return kind === "tablet" ? "tablet" : "android";
}
/** 「iPad・820×1180」。 */
export const fpText = (fp: string): string => `${DEVICE_LABEL[deviceOf(fp)]}・${fp.split("@")[0]!.replace("x", "×")}`;

/** 從哪裡打開網站；空白＝自己打網址、書籤，或瀏覽器沒說。 */
export const SOURCES = { "": "直接打開", icon: "主畫面的圖示", line: "LINE", google: "Google", facebook: "Facebook", instagram: "Instagram", youtube: "YouTube", search: "其他搜尋引擎", web: "其他網站" } as const;
export type Source = keyof typeof SOURCES;
export const isSource = (v: unknown): v is Source => typeof v === "string" && Object.hasOwn(SOURCES, v);
const HOSTS: readonly (readonly [RegExp, Source])[] = [
  [/(^|\.)line\.(me|naver\.jp)$/, "line"],
  [/(^|\.)google\.[a-z.]+$/, "google"],
  [/(^|\.)(facebook|fb|messenger)\.com$/, "facebook"],
  [/(^|\.)instagram\.com$/, "instagram"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"],
  [/(^|\.)(bing|yahoo|duckduckgo|baidu|ecosia)\.[a-z.]+$/, "search"],
];
/** referrer＝從哪一頁點過來；url＝打開的網址（LINE 分享的連結帶 openExternalBrowser）；icon＝從主畫面圖示打開的。 */
export function sourceOf(x: { referrer: string; url: string; ua: string; icon: boolean }): Source {
  if (/\bLine\//i.test(x.ua) || /[?&]openExternalBrowser=1/.test(x.url)) return "line";
  if (/FBAN|FBAV/.test(x.ua)) return "facebook";
  if (/Instagram/.test(x.ua)) return "instagram";
  let host = "";
  try {
    host = new URL(x.referrer).hostname.toLowerCase();
  } catch {
    /* 沒有上一頁 */
  }
  // 自己的網站（登入回來、從別款寰宇 App 過來）不算別的地方。
  if (host && !/(^|\.)hglobal1985\.com$|^localhost$/.test(host)) return HOSTS.find(([re]) => re.test(host))?.[1] ?? "web";
  return x.icon ? "icon" : "";
}

/** 看板上的每一種數字。people＝來過的人（一天算一次）。 */
export const METRICS = [
  { key: "people", label: "來過的人", unit: "人" },
  { key: "visits", label: "打開網站", unit: "次" },
  { key: "views", label: "看影片", unit: "次" },
  { key: "hours", label: "看了多久", unit: "小時" },
  { key: "done", label: "看完的影片", unit: "支" },
  { key: "joined", label: "新來的會員", unit: "人" },
  { key: "orders", label: "報名", unit: "筆" },
  { key: "likes", label: "按讚", unit: "個" },
  { key: "follows", label: "訂閱", unit: "筆" },
  { key: "comments", label: "留言", unit: "則" },
] as const;
export type MetricKey = (typeof METRICS)[number]["key"];
export type DayN = { day: string; n: number };
export type MetricLine = {
  key: MetricKey;
  /** 這段時間一共；「來過的人」是不重複的人數，不是每天加起來。 */
  n: number;
  /** 前一段一樣長的時間；null＝那時候還沒有紀錄。 */
  was: number | null;
  /** 到現在一共（算到昨天，加上今天）；null＝沒有這種數字。 */
  all: number | null;
  days: DayN[];
};
/** 後台「全站統計」：GET /admin/stats?days=7&self=1。 */
export type StatsPage = {
  days: Period;
  today: string;
  /** 從哪一天開始有「誰來過」的紀錄；null＝還沒有。 */
  since: string | null;
  members: number;
  guests: number;
  lines: MetricLine[];
  /** 幾點有人打開：每種裝置 24 格。 */
  hours: Partial<Record<Device | "", number[]>>;
  sources: { key: Source; n: number }[];
  /** 國家代碼 → 次數。 */
  countries: { key: string; n: number }[];
  regulars: { id: string; name: string; avatar: string | null; sub: string; path: string; days: number }[];
  library: {
    courses: number; lessons: number; hours: number; series: number; centers: number; draft: number; archived: number;
    bySeries: { id: string; name: string; path: string; courses: number; lessons: number; hours: number }[];
  };
  /** 其他到現在一共的數字（清單、徽章、開通知的人…），每天凌晨算一次。 */
  more: { label: string; n: number; unit: string }[];
};
/** 排行的種類。人＝不重複的人數；其他是次數。 */
export const TOPS = [
  { key: "course", label: "課程", people: true },
  { key: "lesson", label: "影片", people: false },
  { key: "series", label: "系列", people: true },
  { key: "center", label: "中心", people: true },
  { key: "brand", label: "品牌", people: true },
  { key: "person", label: "人物", people: true },
  { key: "likes", label: "按讚", people: false },
  { key: "follows", label: "訂閱", people: false },
  { key: "page", label: "功能", people: true },
] as const;
export type TopKind = (typeof TOPS)[number]["key"];
export type TopItem = { id: string; title: string; sub: string; path: string | null; pic: string | null; /** 排名用的數字。 */ n: number; /** 補充的一小句：「打開 32 次」。 */ note: string };
export type TopPage = { items: TopItem[]; unit: string };
/** 杜杜龍自己的裝置（不算進統計）。fixed＝他自己登記的；不然是登入過自動記住的，30 天沒用就不算。 */
export type OwnDevice = { fp: string; label: string; at: string; nets: number; fixed: boolean; here: boolean };

/** 一根長條；from～to 是哪幾天。 */
export type SpanBar = { from: string; to: string; n: number };
/**
 * 30 天以內一天一根；90 天一週一根（從今天往回數，每根 7 天，最舊的那根可能不到 7 天）。
 * mean＝一週的數字用平均每天（人數不能把每天加起來，同一個人會重複算）。
 */
export function barsOf(days: readonly DayN[], mean = false): SpanBar[] {
  if (days.length <= 31) return days.map((d) => ({ from: d.day, to: d.day, n: d.n }));
  const out: SpanBar[] = [];
  for (let end = days.length; end > 0; end -= 7) {
    const part = days.slice(Math.max(0, end - 7), end);
    const sum = part.reduce((a, d) => a + d.n, 0);
    out.unshift({ from: part[0]!.day, to: part.at(-1)!.day, n: mean ? Math.round((sum / part.length) * 10) / 10 : sum });
  }
  return out;
}
/** 補滿每一天（沒有的是 0）：從 to 往回數 n 天。 */
export function fillDays(have: ReadonlyMap<string, number>, to: string, n: number): DayN[] {
  return Array.from({ length: n }, (_, i) => {
    const day = addDays(to, i - n + 1);
    return { day, n: have.get(day) ?? 0 };
  });
}
/** 給人看的數字：1,234；小時留一位小數（一百以上不用）。 */
export const numText = (n: number): string => (Number.isInteger(n) || n >= 100 ? Math.round(n) : Math.round(n * 10) / 10).toLocaleString("en-US");
/** 比前一段多還是少：null＝沒得比。 */
export function changeOf(n: number, was: number | null): { up: boolean | null; text: string } | null {
  if (was === null) return null;
  const d = Math.round((n - was) * 10) / 10;
  if (d === 0) return { up: null, text: "一樣多" };
  return { up: d > 0, text: `${d > 0 ? "多" : "少"} ${numText(Math.abs(d))}` };
}
/** 最上面那一句。今天還沒過完，不說多或少，只寫昨天一整天幾人。 */
export function headline(p: Pick<StatsPage, "days" | "members" | "guests" | "lines">): { lead: string; n: number; tail: string } {
  const line = p.lines.find((l) => l.key === "people");
  const n = p.members + p.guests;
  const was = line?.was ?? null;
  if (p.days === 1) return { lead: "今天到現在來了", n, tail: was === null ? "" : `昨天一整天 ${numText(was)} 人` };
  const c = changeOf(n, was);
  return { lead: `${periodText(p.days)}來了`, n, tail: c ? (c.up === null ? `和${beforeText(p.days)}一樣多` : `比${beforeText(p.days)}${c.text} 人`) : "" };
}
/** 24 小時裡最熱的那一段：連續三小時加起來最多的，「晚上 7 點到 10 點」；沒有資料是 null。 */
export function busiest(hours: readonly number[]): { from: number; to: number; text: string } | null {
  if (!hours.some((n) => n > 0)) return null;
  let best = 0;
  const sum = (h: number) => [0, 1, 2].reduce((a, i) => a + (hours[(h + i) % 24] ?? 0), 0);
  for (let h = 1; h < 24; h++) if (sum(h) > sum(best)) best = h;
  const to = (best + 3) % 24;
  return { from: best, to, text: `${hourText(best)}到${hourText(to, partOf(best))}` };
}
const partOf = (h: number): string => (h < 5 ? "凌晨" : h < 11 ? "早上" : h < 13 ? "中午" : h < 18 ? "下午" : "晚上");
/** 「晚上 8 點」；same＝前面已經寫過同一段，就不重複。 */
export function hourText(h: number, same = ""): string {
  const p = partOf(h);
  const n = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${p === same ? " " : `${p} `}${n} 點`;
}
/** 佔幾成：「38%」；太小寫「不到 1%」。 */
export function partText(n: number, all: number): string {
  if (!all || !n) return "0%";
  const p = (n / all) * 100;
  return p < 1 ? "不到 1%" : `${Math.round(p)}%`;
}
