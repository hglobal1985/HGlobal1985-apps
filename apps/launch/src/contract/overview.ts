/** 全站統計總覽（杜杜龍 2026-12-22：後台一頁看懂課程、會員、使用、觀看、按讚、訂閱…，互動式圖表）。 */
export type OverviewTile = {
  key: string;
  /** 分組：內容／會員與使用／互動。 */
  group: "content" | "members" | "engage";
  label: string;
  value: number;
  unit?: string;
  /** 小字說明（例如「草稿 3・封存 1」）。 */
  sub?: string;
  /** 所選期間新增多少（沒有就不顯示）。 */
  added?: number;
  /** 點了要畫哪一條每日趨勢（對應 trends 的 key）。 */
  trend?: string;
};
export type OverviewTrend = { key: string; label: string; unit: string; note?: string; points: { day: string; n: number }[] };
export type OverviewBar = { key: string; label: string; n: number; extra?: string; href?: string };
export type OverviewRank = { key: string; title: string; note?: string; unit: string; bars: OverviewBar[] };
export type SiteOverview = {
  generatedAt: string;
  /** 期間天數（1＝只看今天）。 */
  days: number;
  /** 台灣今天的日期 YYYY-MM-DD。 */
  today: string;
  tiles: OverviewTile[];
  trends: OverviewTrend[];
  /** 開站時段（台灣時間 0–23 點，期間內合計）。 */
  hours: number[];
  ranks: OverviewRank[];
};
export const OVERVIEW_DAYS = [1, 7, 30, 90] as const;
