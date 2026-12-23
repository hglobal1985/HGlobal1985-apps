/** AI 每日用量上限（杜杜龍 2026-12-24）：前後端共用的文字、換算與畫面資料。規則見 docs/rules/ai-center.md「每日用量上限」。 */

/** 額度用完時，畫面、進度列、排隊的檔案都寫這一句。 */
export const AI_WAIT_TEXT = "今天的免費額度用完了，明天早上 8 點後自動繼續";
/** Cloudflare 每天免費的點數（整個帳號共用），台灣早上 8:00 重新計算；超過的每 1,000 點收 0.011 美元。 */
export const AI_FREE_DAILY = 10_000;
export const AI_USD_PER_1000 = 0.011;
export const AI_CAP_DEFAULT = 9_000;
export const AI_CAP_MAX = 100_000;
/** 轉一分鐘聲音要幾點（畫面換算時間用；實際照所選模型算）。 */
export const AI_NEURONS_PER_MINUTE = 46.63;
export const AI_USD_TWD = 32;

/** 金額一律往上取到分：寫在畫面上的「最多」不會比實際少。 */
const cents = (usd: number) => Math.ceil(usd * 100 - 1e-6) / 100;
export const neuronsUsd = (neurons: number) => (Math.max(0, neurons) / 1000) * AI_USD_PER_1000;
/** 每日上限設成 cap 時，一天最多可能多花幾美元（免費額度以內是 0）。 */
export const capExtraUsd = (cap: number) => cents(neuronsUsd(cap - AI_FREE_DAILY));
export const maxUsdOf = (neurons: number) => cents(neuronsUsd(neurons));
export const usdToTwd = (usd: number) => Math.ceil(usd * AI_USD_TWD - 1e-6);
/** 「US$0.27（約 NT$9）」 */
export const moneyText = (usd: number) => `US$${usd.toFixed(2)}（約 NT$${usdToTwd(usd)}）`;

export type AiGrantStatus = "quoted" | "active" | "spent" | "done";
/** 一次付費同意（報價或進行中）。 */
export type AiGrant = {
  id: string;
  status: AiGrantStatus;
  files: number;
  /** 其中已經做完的支數。 */
  filesDone: number;
  minutes: number;
  /** 最多可以花多少（伺服器強制）、目前用了多少。 */
  maxUsd: number;
  usedUsd: number;
  untilAt: string;
};
/** 按「需付費」之後的報價（POST /admin/ai-quota/quote）。ok=false＝不能同意，why 寫原因。 */
export type AiQuote = {
  id: string;
  files: number;
  /** 不知道長度、算不出金額所以沒列入的支數。 */
  unknown: number;
  minutes: number;
  maxUsd: number;
  maxTwd: number;
  /** 轉好後自動請 Claude 校稿大約另外用掉多少 Claude 額度（0＝不會校稿）。 */
  reviewUsd: number;
  names: string[];
  ok: boolean;
  why: string;
};
/** 後台小區塊（GET /admin/ai-quota）。 */
export type AiQuotaView = {
  /** 讀不到額度＝全部 AI 已停下來（不放行）。 */
  readable: boolean;
  cap: number;
  used: number;
  /** 今天另外付費用掉的點數。 */
  paidToday: number;
  /** 逐字稿最多用到幾點（其餘留給別的 AI 功能）。 */
  trCap: number;
  /** 今天已經用完（逐字稿停下來等明天）。 */
  full: boolean;
  resumesAt: string;
  /** 還在等的支數：wait＝等明天、queue＝排隊中、doing＝正在做；minutes 不列（要另外查）。 */
  queue: { wait: number; queue: number; doing: number };
  /** 這個月（台灣時間每月 1 號早上 8 點起算）超過免費額度多花的錢，和每月上限。 */
  month: { usd: number; twd: number; capUsd: number };
  grant: AiGrant | null;
};
