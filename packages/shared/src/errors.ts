/** 給會員看的共用句子。網站這邊暫時回不出結果時，一律用同一句（杜杜龍 2026-12-07 定稿）。 */
export const UPGRADING_TITLE = "網站正在升級中";
export const UPGRADING_HINT = "請3分鐘後再試";
export const UPGRADING_MSG = `${UPGRADING_TITLE}，${UPGRADING_HINT}`;
/** 程式自己出錯時說的（杜杜龍 2026-12-27）：不可以說成「網站正在升級中」，他會以為等一下就好。同時記到後台「系統健康」。 */
export const BROKEN_MSG = "程式出了一點問題，這次沒有完成。已經記下來了，請再試一次";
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

/** 別家服務回的英文錯誤，換成看得懂的中文（畫面上不可以出現一整句英文）；認不得的寫「對方回覆錯誤」。 */
const SAID: readonly (readonly [RegExp, string])[] = [
  [/Protocol error \([\w.]+\): Target closed|Connection closed\.?|Target closed/gi, "瀏覽器開到一半被關掉了"],
  [/(?:\d{3}：)?Not available for live videos?/gi, "直播影片沒有聲音檔"],
  [/(?:(\d{3})：)?error code: ?(\d{3})/gi, "對方伺服器忙碌，代號 $2"],
  [/Maximum call stack size exceeded/gi, "資料太長，處理到一半停下來"],
  [/\s*(?:text|application)\/[\w+.-]+(?:; ?charset=[\w-]+)?/gi, ""],
  [/(?:network )?(?:connection lost|timed? ?out)|The operation was aborted[\w ]*/gi, "等太久沒有回應"],
];
export function sayError(text: string): string {
  const known = SAID.reduce((t, [re, zh]) => t.replace(re, zh), text);
  return known.replace(/[A-Za-z][A-Za-z'’-]*(?:[ ,.:;()]+[A-Za-z][A-Za-z'’-]*){3,}[.)]?/g, "對方回覆錯誤").replace(/[ \t]+([）)])/g, "$1").trim();
}
