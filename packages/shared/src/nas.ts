/** 放短影音微信影片的 NAS：後台「NAS 影片庫」的現況和設定（docs/new/微信影片.md）。 */
import type { Light } from "./ops.ts";
import type { FilmsGone } from "./reel-films.ts";
import { DOWNLOAD_FIRST, type DownloadWho } from "./gate-download.ts";

/** NAS 上認得的影片檔；其他格式一律略過。apps/nas/lib.mjs 的那一份要一樣。 */
export const VIDEO_EXT = /\.(mp4|m4v|mov)$/i;
/** 新放進來的 NAS 影片資料夾誰看得到（之後每個資料夾、檔案都可以自己改）。public＝連沒登入的人也看得到。 */
export const NAS_SEE = [
  { key: "public", label: "公開（沒登入也看得到）" },
  { key: "members", label: "登入的會員" },
  { key: "platinum", label: "寰宇白金以上" },
  { key: "private", label: "只有管理員" },
] as const;
export type NasSee = (typeof NAS_SEE)[number]["key"];

/** 現在的小程式是第幾版；和 apps/nas/lib.mjs 的 VER 一樣，NAS 上跑的比較舊就提醒重新安裝。 */
export const NAS_VER = 3;

export type NasRules = {
  /** 前台：微信影片等幾秒還沒有動靜，就安靜換下一支。 */
  waitSec: number;
  /** 每 5 分鐘看一次，連續幾次沒有回應才通知。 */
  downTimes: number;
  /** 恢復的時候也說一聲。 */
  backTell: boolean;
  /** 幾小時沒有同步就提醒；0＝不提醒。 */
  syncHours: number;
  /** 硬碟剩不到百分之幾就提醒；0＝不提醒。 */
  freePct: number;
  /** 幾分鐘同步一次。 */
  every: number;
  /** 最多登記幾支影片；0＝先不登記新的。 */
  most: number;
  /** 同時最多送幾支；0＝不限。 */
  lines: number;
  /** 一次不見超過百分之幾，先不下架，等管理員確認。 */
  gonePct: number;
  /** 新的 NAS 影片資料夾預設誰看得到。 */
  see: NasSee;
  /** NAS 影片沒有另外設定時誰可以下載。 */
  saveWho: Exclude<DownloadWho, "">;
};
export const NAS_RULES: NasRules = { waitSec: 3, downTimes: 2, backTell: true, syncHours: 2, freePct: 10, every: 10, most: 5000, lines: 100, gonePct: 20, see: "public", saveWho: DOWNLOAD_FIRST as NasRules["saveWho"] };
export const NAS_LIMITS: { [K in keyof NasRules as NasRules[K] extends number ? K : never]: [min: number, max: number] } = {
  waitSec: [1, 15], downTimes: [1, 24], syncHours: [0, 72], freePct: [0, 50], every: [5, 120], most: [0, 100_000], lines: [0, 1000], gonePct: [1, 100],
};

/** NAS 每次同步時回報的。位元組；ver＝小程式第幾版、bin＝垃圾桶裡幾支；plays、out、peak＝今天播幾次、送出多少、同時最多幾支。 */
export type NasPulse = { ver: number; films: number; bytes: number; bin: number; free: number; total: number; plays: number; out: number; peak: number; busy: number };
/** 別台機器送來的：只收數字。 */
export function cleanPulse(v: unknown): NasPulse {
  const s = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const n = (k: string) => Math.max(0, Math.round(Number(s[k])) || 0);
  return { ver: n("ver"), films: n("films"), bytes: n("bytes"), bin: n("bin"), free: n("free"), total: n("total"), plays: n("plays"), out: n("out"), peak: n("peak"), busy: n("busy") };
}
/** 硬碟還剩百分之幾；不知道是 null。 */
export const freeOf = (p: Pick<NasPulse, "free" | "total"> | null): number | null => (p?.total ? Math.floor((p.free / p.total) * 100) : null);

/** 斷過一次：從什麼時候到什麼時候；until 空白＝還沒恢復。 */
export type Outage = { since: string; until: string };
/** GET /admin/nas（POST /admin/nas/check＝現在問一次、/admin/nas/sync＝叫它馬上同步）。on＝網站這邊設好了沒。 */
export type NasPage = {
  on: boolean;
  state: Light;
  text: string;
  pulse: (NasPulse & { at: string }) | null;
  /** 行動大學現在有幾支（自動下架、刪掉的不算）。 */
  live: number;
  /** 最近 30 天，新的在前面。 */
  outages: Outage[];
  /** 在行動大學改過、還沒寫回 NAS 的有幾支。 */
  edits: number;
  gone: FilmsGone;
};
/** 幾次、一共多久：「斷過 2 次，共 35 分鐘」；沒有是空白。 */
export function outageText(list: readonly Outage[], now: number): string {
  if (!list.length) return "";
  return `斷過 ${list.length} 次，共 ${minutesText(list.reduce((n, x) => n + lastedMin(x, now), 0))}`;
}
export const lastedMin = (x: Outage, now: number): number => Math.max(1, Math.round(((x.until ? Date.parse(x.until) : now) - Date.parse(x.since)) / 60_000));
export const minutesText = (n: number): string => (n < 60 ? `${n} 分鐘` : n < 48 * 60 ? `${Math.floor(n / 60)} 小時${n % 60 ? ` ${n % 60} 分` : ""}` : `${Math.round(n / 1440)} 天`);
