/** 額度與花費（杜杜龍 2026-12-24：後台要能查各種額度用量，包括雲端瀏覽器、雲端伺服器主機…）。規則見 docs/rules/performance-ops.md「額度與花費」。 */
export type CloudGroup = "host" | "ai" | "store" | "other";
/** 一條額度：已用／免費包含多少。 */
export type CloudMeter = {
  label: string;
  used: number;
  /** 免費（或方案內）包含多少；null＝沒有上限。 */
  limit: number | null;
  unit: string;
  /** 用完之後會怎樣（白話）。 */
  over: string;
  /** 這一條超過免費額度的花費（美元，估算）。 */
  usd: number;
};
export type CloudDay = { day: string; n: number; usd: number };
export type CloudItem = {
  key: string;
  group: CloudGroup;
  icon: string;
  /** 白話名稱。 */
  title: string;
  /** Cloudflare 帳單上的名稱（對帳用）。 */
  tech: string;
  /** App 的哪些功能會用到。 */
  what: string;
  /** 多久重新計算。 */
  cycle: string;
  /** cloudflare＝超過會加在 Cloudflare 帳單；credit＝從別家的額度扣；free＝用完就停或降級，不會收費。 */
  bill: "cloudflare" | "credit" | "free";
  meters: CloudMeter[];
  usd: number;
  /** 每天用多少（沒有就空的）；dayUnit＝n 的單位。 */
  days: CloudDay[];
  dayUnit: string;
  /** 這段期間主要用在哪裡（由多到少）。 */
  parts?: { label: string; n: number }[];
  partUnit?: string;
  /** 現在的狀況（例如伺服器主機最近 1 小時開了幾分鐘）；warn＝要注意。 */
  live?: { text: string; warn: boolean };
  note?: string;
  error?: string;
  link?: { path: string; label: string };
};
export type CloudUsage = {
  generatedAt: string;
  /** Cloudflare 帳單月（每月 12 日起）：第一天、最後一天、今天第幾天、共幾天。 */
  period: { from: string; to: string; nth: number; total: number };
  /** 固定月租（美元）。 */
  baseUsd: number;
  /** 這個帳單月到現在，超過免費額度的花費合計（美元，估算）。 */
  usd: number;
  items: CloudItem[];
};
/** 用到免費額度的幾成（取最高的那一條）；沒有上限的不算。 */
export const cloudPct = (i: Pick<CloudItem, "meters">): number => Math.max(0, ...i.meters.map((m) => (m.limit ? m.used / m.limit : 0)));
export const CLOUD_NEAR = 0.8;
/** 估算台幣用的匯率（和逐字稿批次設定同一個）。 */
export const TWD_PER_USD = 32;
