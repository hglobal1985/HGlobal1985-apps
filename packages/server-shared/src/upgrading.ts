/**
 * 「網站正在升級中」唯一一份文字（杜杜龍 2026-12-07 定稿，全生態系統共用：行動大學、繳作業系統的後端與 App 都從這裡取）。
 *
 * 用在：AI 正在部署更新、伺服器錯誤、會員中心暫時連不上、維護中……任何「網站這邊暫時回不出結果」的情況。
 * 畫面一律用共用元件 UpgradingView（packages/ui/src/ui/upgrading-view.tsx，升級動畫＋這兩行字）；
 * 整頁錯誤 ErrorView 收到這一類訊息會自動改顯示 UpgradingView。不要在別處另寫一句意思相同的話。
 *
 * 取代的舊文字（2026-12-07 前）：「網站功能正在升級中、請稍候再試」（行動大學 11-24）、「系統升級中，請稍後再試」「系統忙碌，請稍後再試」
 * （繳作業）、「系統維護中，請稍後再試」（會員中心 app_unavailable）、手機明明有網路時顯示的「網路連線不穩定，請稍後再試」。
 */
export const UPGRADING_TITLE = "網站正在升級中";
export const UPGRADING_HINT = "請3分鐘後再試";
export const UPGRADING_MSG = `${UPGRADING_TITLE}，${UPGRADING_HINT}`;

/** 手機／電腦本身沒有連上網路（瀏覽器回報離線）時才用這句；其他連不上的情況一律當作網站升級中。 */
export const OFFLINE_MSG = "目前沒有連上網路，請檢查網路後再試";

/** 舊版文字：新版 App 收到舊後端（或舊快取）傳來的這些訊息，也當作升級中顯示。 */
const LEGACY = ["網站功能正在升級中、請稍候再試", "系統升級中，請稍後再試", "系統忙碌，請稍後再試", "系統維護中，請稍後再試", "網路連線不穩定，請稍後再試", "網路不穩，請稍後再試"];

/** 這則錯誤訊息是不是「網站暫時無法服務」這一類（要顯示升級中畫面）。空字串也算（沒有具體原因）。 */
export function isUpgradingMessage(message: string | null | undefined): boolean {
  const m = (message ?? "").trim();
  return !m || m === UPGRADING_MSG || LEGACY.includes(m);
}

/** 連線失敗（fetch 丟出例外）時要顯示哪一句：裝置真的離線＝請檢查網路；否則＝網站升級中（部署更新期間常見）。 */
export function networkFailMessage(): string {
  const nav = (globalThis as { navigator?: { onLine?: boolean } }).navigator;
  return nav && nav.onLine === false ? OFFLINE_MSG : UPGRADING_MSG;
}
