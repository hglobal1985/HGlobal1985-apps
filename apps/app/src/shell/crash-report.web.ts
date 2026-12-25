/** 沒有人接住的錯誤（網頁版）：悄悄回報，後台「系統健康」看得到。 */
import { reportCrash } from "@kit/data";
import { reloadOnce } from "@kit/data/reload";

const STALE = /Loading module|dynamically imported module|Unable to resolve module|Failed to fetch|load.*chunk/i;
/** 網站剛更新、舊的程式檔已經不在：自動重新載入一次。 */
export const reloadIfStale = (e: unknown): boolean => STALE.test(String((e as Error | null)?.message ?? e)) && reloadOnce();

export function installCrashReport(): void {
  window.addEventListener("error", (e) => {
    // 瀏覽器外掛、跨網站程式的錯誤（沒有內容）不是我們的，不報。
    if (e.error && !/^chrome-extension:/.test(e.filename)) reportCrash(e.error, "window", location.pathname);
  });
  window.addEventListener("unhandledrejection", (e) => {
    const r: unknown = e.reason;
    // 連不上、被取消、伺服器說不行：畫面自己會處理，不是程式壞掉。
    if (r instanceof Error && r.name !== "RequestError" && r.name !== "AbortError") reportCrash(r, "promise", location.pathname);
  });
}
