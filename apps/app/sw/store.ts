/** 離線程式用到的三個箱子，和「現在是誰」。換人登入或登出，個人的兩個箱子整個清掉。 */

/** next＝下一次打開短影音要用的整頁；pages＝看過的頁（沒網路時用）；files＝App 的程式檔、圖示（不含個人資料，留著）。 */
export const NEXT = "hg-next-1";
export const PAGES = "hg-pages-1";
export const FILES = "hg-files-1";
/** 下一次要用的那一頁存在這個名字底下。 */
export const PAGE_KEY = "/__next";
/** 存的時候記在回應檔頭上的事：是誰的、用到什麼時候、已經用過了。 */
export const H = { who: "x-hg-id", until: "x-hg-until", used: "x-hg-used", total: "x-hg-total" } as const;

/** 蘋果的瀏覽器：影片的開頭不由離線程式給（它對分段很挑，寧可走網路）。 */
export const APPLE = /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Edg|Android/.test(navigator.userAgent);
type Net = { saveData?: boolean; effectiveType?: string; downlink?: number };
/** 省流量模式不先抓；網路慢的只先抓封面，不跟正在看的影片搶。 */
export const net = (): "none" | "small" | "full" => {
  const n = (navigator as { connection?: Net }).connection;
  if (n?.saveData) return "none";
  return (n?.effectiveType && n.effectiveType !== "4g") || (n?.downlink ?? 9) < 4 ? "small" : "full";
};

declare const self: ServiceWorkerGlobalScope;
/**
 * 瀏覽器每次換頁會一邊叫醒這支程式、一邊先去問伺服器（才不會多等）。短影音已經有存好的整頁時，
 * 帶上 have，伺服器回一個空的就好，不跟影片搶網路（apps/learn/src/shell/headers.ts 的 hasNext）。
 */
export const tell = (have: boolean): Promise<unknown> => (self.registration.navigationPreload?.setHeaderValue(have ? "have" : "true") ?? Promise.resolve()).catch(() => undefined);

/** 每清一次加一：正在抓的那一批如果是清掉以前開始的，就不可以存進去。 */
let turn = 0;
export const now = () => turn;
/** 剛剛有人登入或登出：在重新存好之前，存的都不能用。 */
let dirty = false;
export const isDirty = () => dirty;
export const settled = () => void (dirty = false);
export async function forget(): Promise<void> {
  turn++;
  dirty = true;
  await Promise.all([caches.delete(NEXT), caches.delete(PAGES), tell(false)]);
}
/** 只有我們要的檔頭：登入憑證（Set-Cookie）不可以跟著存進來。 */
export function clean(r: Response, more: Record<string, string> = {}): Headers {
  const h = new Headers(more);
  for (const k of ["content-type", "content-security-policy", "referrer-policy", "permissions-policy", "x-content-type-options", "x-frame-options"]) {
    const v = r.headers.get(k);
    if (v) h.set(k, v);
  }
  return h;
}
export const isPage = (r: Response): boolean => r.ok && !r.redirected && r.headers.get("x-hg-page") === "1";
