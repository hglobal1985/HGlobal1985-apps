/**
 * 找課裡在原地打開的那幾種：每一種都是（杜杜龍 2026-12-31：點法要統一），右上角的箭頭才去它的整頁；哪一區想直接進整頁，後台「找課的標題列」可以改。
 * person＝寰宇明星，裡面是他分享過的教材；course 列教材；recipe、file 沒有清單，內容直接放在下面。
 * 單獨一個檔案：換頁時要先抓哪些資料（first/walk.ts）在第一次下載裡，不可以把整份 find.ts 帶進去。
 */
export const OPENS = ["series", "brand", "center", "person", "album", "tag", "course", "recipe", "file"] as const;
export type OpenKind = (typeof OPENS)[number];
export const opens = (kind: string): kind is OpenKind => (OPENS as readonly string[]).includes(kind);
/** 裡面沒有一筆一筆的：按住先看一眼看的就是它自己。 */
export const isAlone = (kind: string): boolean => kind === "recipe" || kind === "file";
