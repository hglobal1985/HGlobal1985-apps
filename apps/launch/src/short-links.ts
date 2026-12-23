/** 縮寫規則：英文字母（大小寫都可以，網址照設定的大小寫顯示，輸入時不分大小寫）、數字、連字號，2～30 字，不能以連字號開頭或結尾。 */
export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])$/i;

/** 總部（沒有主辦中心）課程的專屬網址前綴：/hq/…（舊網址，只留別名，已不再產生）。「hq」是保留縮寫，中心不能用。 */
export const HQ_SLUG = "hq";

/** 網站本身的頁面路徑，不能拿來當縮寫（否則短網址會蓋掉正常頁面）。 */
export const RESERVED_SLUGS = new Set([
  "courses", "course", "learn", "learning", "notices", "me", "admin", "orders", "settings", "achievements", "auth",
  "privacy", "support", "api", "assets", "static", "login", "logout", "home", "index", "app", "www", "c", "s", "hq", "people",
  "album", "finder", "files", "line", "line-bind", "locker", "locker-join", "f", "tag", "reel", "open-guide", // 檔案與相簿、Line儲存櫃（杜杜龍 2026-12-11）、檔案標籤 /tag（2026-12-21）
]);

/** 課程網址名稱的可接受寫法：原樣、去掉前導 0（-001→-1）、補成三位數（相容舊網址）。 */
export function urlNameVariants(name: string): string[] {
  const m = /^(.*-)(\d+)$/.exec(name);
  if (!m) return [name];
  const n = String(Number(m[2]));
  return [...new Set([name, `${m[1]}${n}`, `${m[1]}${n.padStart(3, "0")}`])];
}
