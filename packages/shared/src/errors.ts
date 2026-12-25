/** 給會員看的共用句子。網站這邊暫時回不出結果時，一律用同一句（杜杜龍 2026-12-07 定稿）。 */
export const UPGRADING_TITLE = "網站正在升級中";
export const UPGRADING_HINT = "請3分鐘後再試";
export const UPGRADING_MSG = `${UPGRADING_TITLE}，${UPGRADING_HINT}`;
export const OFFLINE_MSG = "目前沒有連上網路，請檢查網路後再試";

/** 伺服器回的錯誤長這樣：{ error: { code, message } }。 */
export type ApiErrorBody = { error: { code: string; message: string } };
/** 會員中心這一刻沒有回答：不是沒有權限，等一下會自動再試。 */
export const IDENTITY_BUSY = "identity_busy";

export function isUpgrading(message: string | null | undefined): boolean {
  const m = (message ?? "").trim();
  return !m || m === UPGRADING_MSG;
}
/** 連不上時要顯示哪一句：裝置真的離線＝請檢查網路；否則＝網站升級中。 */
export function networkFailMessage(): string {
  const nav = (globalThis as { navigator?: { onLine?: boolean } }).navigator;
  return nav && nav.onLine === false ? OFFLINE_MSG : UPGRADING_MSG;
}
