/** 離線程式的箱子叫什麼、記在檔頭上的事。App 要拿「下一次的那一頁」來用時也看這裡（features/reels/open-stage.web.ts）。 */
import { DOCS, KEPT_MARK, SHELF, SOUNDS } from "../../../packages/kit/src/data/shelf-rules.ts";

/** next＝下一次打開短影音要用的整頁；pages＝看過的頁；files＝App 的程式檔、圖示（不含個人資料，留著）。 */
export const NEXT = "hg-next-1";
export const PAGES = "hg-pages-1";
export const FILES = "hg-files-1";
/** 有個人內容的箱子：換人登入、登出時整箱清掉。後面三個是 App 自己存的（看過的內容、講義、存到手機的聲音）。 */
export const PERSONAL = [NEXT, PAGES, SHELF, DOCS, SOUNDS];
/** 檔名帶內容編號（10 碼以上）的檔：程式、樣式、圖示字型。換了內容就換名字，存了不用再問。 */
export const HASHED = /^\/(_hg|_expo|assets)\/.*[0-9a-f]{10,}\.\w+$/;
/** 下一次要用的那一頁存在這個名字底下。 */
export const PAGE_KEY = "/__next";
/** 存的時候記在回應檔頭上的事：是誰的、哪一版畫的、什麼時候存的、用到什麼時候、已經用過幾次、影片總共多大、佈景記號。 */
export const H = { who: "x-hg-id", ver: "x-hg-ver", at: "x-hg-at", until: "x-hg-until", used: "x-hg-used", total: "x-hg-total", look: "x-hg-look" } as const;
/** 網頁裡從這裡開始是資料（前面是畫面）。 */
export const DATA = '<script type="application/json" id="hg-data">';
/** 存進手機的整頁，在 <html> 上做記號：App 才知道裡面的資料是上次的，要在背後重新問。 */
export const markKept = (html: string): string => html.replace("<html", `<html ${KEPT_MARK}`);
/** 裡面是蘋果的瀏覽器（Safari、iPhone 上的每一家；電腦版 Edge、Chrome 不是）。 */
export const isApple = (ua: string): boolean => /iPhone|iPad|iPod/.test(ua) || (/AppleWebKit/.test(ua) && !/Chrome|Chromium|Edg|Android/.test(ua));
