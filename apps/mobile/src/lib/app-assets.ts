/** 共用元件會用到的 App 圖檔與名稱（每個 App 各自提供）：APP_LOGO＝看圖程式左上角標誌、APP_NAME＝「加入主畫面」卡片上的 App 名稱。 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
export const APP_LOGO = require("../../assets/logo.png");
export const APP_NAME = "寰宇行動大學";
/** 錯誤回報（共用元件 lib/error-report.ts）送到哪裡：手機 App 用完整網址、網頁版用同網站的路徑。 */
export const APP_ORIGIN = "https://learn.hglobal1985.com";
export const ERROR_REPORT_PATH = "/api/v2/client-errors";
/** 沒有封面／封面圖失聯時的預設封面（共用元件 ThumbFallback、SafeImage 用；杜杜龍 2026-12-09：一律用新版 App 圖示「書本幼苗」，舊版綠色學士帽永久刪除）。由 assets/icon.png 縮成 320px。 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
export const APP_FALLBACK_COVER = require("../../assets/cover-fallback.jpg");
/** 預設封面的底色＝App 圖示四邊的顏色（寬的框左右才不會露出別的顏色）。 */
export const APP_FALLBACK_BG = "#01481A";
