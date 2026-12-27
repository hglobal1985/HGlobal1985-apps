/** 找課裡在原地打開、下面列出裡面有什麼的六種（person＝寰宇明星，裡面是他分享過的教材）。單獨一個檔案：換頁時要先抓哪些資料（first/walk.ts）在第一次下載裡，不可以把整份 find.ts 帶進去。 */
export const OPENS = ["series", "brand", "center", "person", "album", "tag"] as const;
export type OpenKind = (typeof OPENS)[number];
export const opens = (kind: string): kind is OpenKind => (OPENS as readonly string[]).includes(kind);
