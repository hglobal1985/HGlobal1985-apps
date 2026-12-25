/**
 * 雲端花費（後台「雲端花費」）：每一項用了多少、超過免費額度多花多少錢。
 * 用量和金額都由「用量保全」算好（它每 5 分鐘問一次 Cloudflare），這裡只負責整理給人看。金額是估計，帳單以 Cloudflare 為準。
 */

/** 換算台幣用的匯率（和用量保全寄的信同一個）。 */
export const TWD = 32;
export const twd = (usd: number): number => Math.round(usd * TWD);
/** 「0 元」「不到 1 元」「1,234 元」。 */
export function twdText(usd: number): string {
  const n = usd * TWD;
  return n > 0.005 && n < 1 ? "不到 1 元" : `${Math.round(n).toLocaleString("en-US")} 元`;
}
/** 用量的數字：大的不寫小數，小的寫到看得出不是 0。 */
export function amountText(n: number): string {
  if (n === 0) return "0";
  if (n < 0.01) return "不到 0.01";
  return n.toLocaleString("en-US", { maximumFractionDigits: n >= 100 ? 0 : n >= 10 ? 1 : 2 });
}
/** Cloudflare 照自己的日期算（台灣早上八點換日）。 */
export const cloudDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** 一種服務。used、included 已經換成 unit 的單位；share＝用掉免費額度的幾成（1＝剛好用完）。 */
export type CostItem = {
  id: string;
  name: string;
  used: number;
  included: number;
  unit: string;
  share: number;
  /** 這一期多花的美元。 */
  usd: number;
  /** 儲存空間：現在多大（GB）。 */
  now: number | null;
  /** 多久重新算一次：「這期」「今天」「這個月」。 */
  period: string;
  /** 現在查不到這一項。 */
  unknown: boolean;
  note?: string;
  /** 哪一頁可以調。 */
  link?: string;
};
/** 一天多花多少；usd null＝那天還沒有開始記。top＝花在哪幾項（多的在前面）。 */
export type CostDay = { day: string; usd: number | null; top: { name: string; usd: number }[] };
export type CostPause = { app: string; name: string; at: string; reason: string };
/** 一個資料庫：最大只能 10 GB，快滿要先搬。 */
export type DbSize = { name: string; label: string; gb: number | null };
export const DB_MAX_GB = 10;
export type CostPage = {
  /** ""＝正常；key＝金鑰不能用了；blind＝一直查不到；none＝還沒有給金鑰；off＝連不到用量保全。 */
  problem: "" | "key" | "blind" | "none" | "off";
  /** 最近一次查到用量的時間。 */
  at: string | null;
  /** 帳單的這一期：起訖（含最後一天）、今天是第幾天、一共幾天、每月幾號開始。 */
  cycle: { from: string; to: string; nth: number; total: number; day: number };
  /** 固定月費（不算多花）。 */
  planUsd: number;
  /** 這一期多花的美元。 */
  usd: number;
  /** 照最近幾天的速度，到這一期結束大約多花多少；還看不出來＝null。 */
  guess: number | null;
  items: CostItem[];
  /** 不在 Cloudflare 帳單上的：Claude、影片播放、縮圖。 */
  others: CostItem[];
  days: CostDay[];
  paused: CostPause[];
  dbs: DbSize[];
  /** 用量異常時寄信給誰、是哪一個 Cloudflare 帳號（只給這一頁看，不存進資料庫）。 */
  mail: string;
  account: string;
};

const DAY = 86_400_000;
const add = (day: string, n: number): string => cloudDay(Date.parse(day) + n * DAY);
/** 存的是「這一期到當天為止」的累計；相減才是那一天多花的。中間漏記的，算在下一次記到的那天。 */
export function costDays(rows: readonly { day: string; item: string; usd: number }[], from: string, today: string, names: Readonly<Record<string, string>>): CostDay[] {
  const byDay = new Map<string, Map<string, number>>();
  for (const r of rows) if (r.day >= from && r.day <= today) byDay.set(r.day, (byDay.get(r.day) ?? new Map<string, number>()).set(r.item, r.usd));
  const first = [...byDay.keys()].sort()[0];
  const sum = new Map<string, number>();
  const out: CostDay[] = [];
  for (let day = from; day <= today; day = add(day, 1)) {
    const got = byDay.get(day);
    const top: { name: string; usd: number }[] = [];
    for (const [item, usd] of got ?? []) {
      // 期中才開始記的第一天：前面累計的不知道是哪一天花的，不算在這一天。
      const more = day === first && day > from ? 0 : usd - (sum.get(item) ?? 0);
      sum.set(item, usd);
      if (more > 0.00001) top.push({ name: names[item] ?? item, usd: more });
    }
    top.sort((a, b) => b.usd - a.usd);
    out.push({ day, usd: !first || day < first ? null : top.reduce((a, x) => a + x.usd, 0), top });
  }
  return out;
}
/** 照最近七天（今天還沒過完，不算）的速度，估到這一期結束多花多少。 */
export function guessUsd(usd: number, days: readonly CostDay[], left: number): number | null {
  const full = days.slice(0, -1).filter((d) => d.usd !== null).slice(-7);
  if (full.length < 2) return null;
  return usd + (full.reduce((a, d) => a + (d.usd ?? 0), 0) / full.length) * Math.max(0, left);
}
/** 要注意的（用掉八成、已經多花錢、查不到）放前面，其餘照用掉幾成排。 */
export const costHot = (i: CostItem): boolean => i.unknown || i.usd > 0 || i.share >= 0.8;
export const costSort = (list: readonly CostItem[]): CostItem[] => [...list].sort((a, b) => Number(costHot(b)) - Number(costHot(a)) || b.usd - a.usd || b.share - a.share);

/** 檔案一直放著，一個月多少美元（前 10 GB 免費）。調容量上限時旁邊要寫的就是這個。2027-03-15 起漲價。 */
export const fileMonthUsd = (gb: number, now = Date.now()): number => Math.max(0, Math.ceil(gb) - 10) * (now < Date.UTC(2027, 2, 15) ? 0.015 : 0.0185);
