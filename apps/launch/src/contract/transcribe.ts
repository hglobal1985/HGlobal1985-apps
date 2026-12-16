/**
 * Line儲存櫃影片、音檔的 AI 逐字稿（杜杜龍 2026-12-16，規則見 docs/rules/line-locker.md「AI 逐字稿」）。
 * 每位上傳者每天可以轉的分鐘數＝依獎銜（取達到的最高一級）＋年資等級×每年加碼＋特殊會員加碼；特殊會員設 0＝不限量。
 */

/** 預設「依獎銜每天分鐘數」用的獎銜順序（會員中心的獎銜代碼，由低到高；15% 以上才有）。 */
const RANKS_FROM_15 = [
  "Percent_15", "Bronze", "Percent_18", "Percent_21", "Silver_Producer", "Gold_Producer",
  "Platinum", "Ruby", "Founders_Platinum", "Founders_Ruby", "Pearl", "Sapphire", "Founders_Sapphire", "Emerald", "Founders_Emerald",
  "Diamond", "Founders_Diamond", "Executive_Diamond", "GAR_Executive_Diamond", "Founders_Executive_Diamond", "GAR_Founders_Executive_Diamond",
  "Double_Diamond", "GAR_Double_Diamond", "Founders_Double_Diamond", "GAR_Founders_Double_Diamond",
  "Triple_Diamond", "GAR_Triple_Diamond", "Founders_Triple_Diamond", "GAR_Founders_Triple_Diamond",
  "Crown", "GAR_Crown", "Founders_Crown", "GAR_Founders_Crown",
  "Crown_Ambassador", "GAR_Crown_Ambassador", "Founders_Crown_Ambassador", "GAR_Founders_Crown_Ambassador",
];
/** 預設（杜杜龍 2026-12-16）：15% 以上 1 分鐘，每多一階 +2 分鐘；白金以上每多一階 +5 分鐘。 */
export const DEFAULT_TRANSCRIBE_TIERS: { rank: string; min: number }[] = (() => {
  const out: { rank: string; min: number }[] = [];
  let min = 1;
  RANKS_FROM_15.forEach((rank, i) => {
    if (i > 0) min += i >= RANKS_FROM_15.indexOf("Platinum") ? 5 : 2;
    out.push({ rank, min });
  });
  return out;
})();
export const TRANSCRIBE_TIER_MAX = 60;

/** 逐字稿的狀態：排隊中、轉換中、今天額度用完（明天自動接著做）、完成、失敗。 */
export type TranscriptStatus = "queued" | "working" | "paused" | "done" | "failed";
export type LockerTranscript = {
  /** 上傳者有沒有打開（關掉＝分享頁不顯示，已轉好的文字留著，再打開不用重轉、不扣分鐘）。 */
  enabled: boolean;
  status: TranscriptStatus;
  /** 已轉好的段數／總段數（每段約 1 分鐘；總段數不知道時是 0）。 */
  partsDone: number;
  partsTotal: number;
  text: string;
  /** 狀態說明（例：今天的逐字稿分鐘數用完了，明天自動接著做）。 */
  note: string;
  updatedAt: string | null;
};
/** 上傳者今天的逐字稿分鐘數。limit＝0 表示不限量。 */
export type TranscribeQuota = { limit: number; used: number; unlimited: boolean; /** 依獎銜、年資、特殊加碼各多少（畫面說明用）。 */ base: number; yearBonus: number; extra: number; level: number };
/** 後台：特殊會員加碼（extraMin＝0 表示不限量）。 */
export type TranscribeOverride = { sub: string; name: string; extraMin: number; note: string; updatedAt: string };
