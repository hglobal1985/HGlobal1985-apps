import { setting, shape } from "./def.ts";

/** 縮圖的格式與每月上限。寬度固定在伺服器程式裡（domains/media/thumbs.ts），不開放設定。 */
export type ThumbRules = {
  on: boolean;
  format: "webp" | "jpeg" | "avif";
  quality: number;
  /** 一個月最多新做幾張（Cloudflare 免費 5,000 張）；相簿照片最多用其中幾 %，留給封面。 */
  monthly: number;
  albumPct: number;
  /** 改版前就做好的那一批縮圖：格式和畫質都沒改時繼續用，不用全部重做。 */
  kept: { format: string; quality: number; sig: string };
};
const THUMBS: ThumbRules = { on: true, format: "webp", quality: 60, monthly: 5000, albumPct: 70, kept: { format: "", quality: 0, sig: "" } };
const thumbs = shape(THUMBS, { quality: [30, 95], monthly: [0, 1_000_000], albumPct: [0, 100] });

/** 下載教材檔案的規矩。 */
export type DownloadRules = {
  /** 下載連結幾秒內有效。 */
  ticketSec: number;
  /** 每人每天最多幾次、最多多少 MB；0＝不限。 */
  dailyCount: number;
  dailyMb: number;
  /** 從網址或雲端硬碟匯入的檔案，一個最大多少 MB。 */
  importMb: number;
};
const DOWNLOADS: DownloadRules = { ticketSec: 120, dailyCount: 30, dailyMb: 10240, importMb: 300 };

/** 短片：沒有切開始結束的影片，多少分鐘以內自動算短片（人指定過的不動）。改了要重算全部教材，所以從編輯工作室的「短片規則」頁改。 */
export type ShortRule = { maxMinutes: number };
const SHORTS: ShortRule = { maxMinutes: 15 };

/** 「studio」這一區的設定（誰負責見 docs/new/07-分工.md）。 */
export const studioSettings = {
  thumbs: setting(THUMBS, (v) => {
    const t = thumbs(v);
    return ["webp", "jpeg", "avif"].includes(t.format) ? t : { ...t, format: THUMBS.format };
  }),
  shorts: setting(SHORTS, shape(SHORTS, { maxMinutes: [1, 600] })),
  downloads: setting(DOWNLOADS, shape(DOWNLOADS, { ticketSec: [30, 3600], dailyCount: [0, 1000], dailyMb: [0, 1_000_000], importMb: [1, 2000] })),
};
