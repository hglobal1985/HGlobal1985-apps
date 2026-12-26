/** 沒有人接住的錯誤（網頁版）：悄悄回報，後台「系統健康」看得到。 */
import { reportCrash, startOver } from "@kit/data";
import { reloadOnce } from "@kit/data/reload";
import { forgetStay } from "@kit/layers";
import { dropPages } from "./watch.web.ts";

/** 程式檔下載不到（網站剛更新、網路斷一下）。 */
const isMissing = (e: unknown): boolean => /Loading module|dynamically imported module|Chunk .* did not finish/i.test(String((e as Error | null)?.message ?? e));
/** 網站剛更新、舊的程式檔已經不在：自動重新載入一次。 */
export const reloadIfStale = (e: unknown): boolean => isMissing(e) && reloadOnce();
let last = 0;
/**
 * 按「再試一次」：手機裡存的、記得的位置都先丟掉（說不定就是那一份舊的害它壞掉），再重畫。
 * 程式檔沒下載到、一分鐘內又壞一次的，整頁重新載入。
 */
export function tryAgain(e: unknown, redraw: () => unknown): void {
  const whole = isMissing(e) || Date.now() - last < 60_000;
  last = Date.now();
  forgetStay(whole);
  startOver();
  if (whole) void dropPages().then(() => window.location.reload());
  else redraw();
}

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
