/** 離線程式的三個箱子叫什麼、記在檔頭上的事。App 要拿「下一次的那一頁」來用時也看這裡（features/reels/open-stage.web.ts）。 */
/** next＝下一次打開短影音要用的整頁；pages＝看過的頁（沒網路時用）；files＝App 的程式檔、圖示（不含個人資料，留著）。 */
export const NEXT = "hg-next-1";
export const PAGES = "hg-pages-1";
export const FILES = "hg-files-1";
/** 下一次要用的那一頁存在這個名字底下。 */
export const PAGE_KEY = "/__next";
/** 存的時候記在回應檔頭上的事：是誰的、用到什麼時候、已經用過了、影片總共多大。 */
export const H = { who: "x-hg-id", until: "x-hg-until", used: "x-hg-used", total: "x-hg-total" } as const;
/** 網頁裡從這裡開始是資料（前面是畫面）。 */
export const DATA = '<script type="application/json" id="hg-data">';
