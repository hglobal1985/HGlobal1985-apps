/** 從打包好的程式讀出「哪一個網址要下載哪些程式檔」，讓伺服器在網頁裡就先叫瀏覽器去抓，不用一個等一個。 */
import { entries } from "../src/shell/match.ts";

/** 每個檔是第幾號：路由檔的名單、短網址頁裡面的名單（src/shell/short.tsx 的 PAGES）寫法不一樣。 */
const ROUTE = /"(\.\/[^"]+\.[jt]sx?)":\{enumerable:!0,get:\(\)=>r\(d\[\d+\]\)\(d\[(\d+)\],d\.paths\)\}/g;
const KIND = /[{,](\w+):[\w.(),]*?\(\(\)=>r\(d\[\d+\]\)\(d\[(\d+)\],d\.paths\)\)/g;
/** 找到有這幾個字的那一段程式，讀出 { 名稱 → 要下載哪些檔 }；沒有就回 null。 */
function filesIn(text, mark, names = ROUTE) {
  const at = text.indexOf(mark);
  if (at < 0) return null;
  const from = text.lastIndexOf("__d(", at);
  const to = text.indexOf("\n__d(", at);
  const part = text.slice(from, to < 0 ? undefined : to);
  // 前半：每個檔是第幾號；後半：第幾號要下載哪些檔。
  const num = [...part.matchAll(names)].map((m) => [m[1], Number(m[2])]);
  const tail = /\},\d+,(\{.*?\})\);\s*(?:\n|$)/s.exec(part);
  if (!num.length || !tail) throw new Error("看不懂打包結果：Expo 換了寫法，請修 apps/app/scripts/pages-map.mjs");
  const deps = JSON.parse(tail[1].replace(/([{,])(\d+|paths):/g, '$1"$2":'));
  return new Map(num.map(([key, n]) => [key, deps.paths?.[String(deps[String(n)])] ?? []]));
}
/** 短網址（/013、/TW1234567…）全部是同一個路由檔，裡面照「這是什麼」再抓一頁：哪一種要下載哪些檔。 */
export function kindsMap(chunks) {
  const list = chunks.map((x) => filesIn(x, "請選一位", KIND)).find(Boolean);
  if (!list?.has("course") || !list.has("center")) throw new Error("找不到短網址各種頁面的名單，請修 apps/app/scripts/pages-map.mjs");
  return Object.fromEntries(list);
}
/** 回傳 [網址的比對式, 檔案網址[]][]，越明確的越前面。entry＝第一包；chunks＝其他每一包（後台的頁登記在其中一包，見 features/admin/pages.tsx）。 */
export function pagesMap(entry, chunks) {
  const main = filesIn(entry, '"./(tabs)/home.tsx":{');
  if (!main) throw new Error("第一包裡找不到頁面名單，請修 apps/app/scripts/pages-map.mjs");
  const admin = chunks.map((x) => filesIn(x, '"./backups/[day].tsx":{')).find(Boolean);
  if (!admin) throw new Error("找不到後台頁面的名單，請修 apps/app/scripts/pages-map.mjs");
  const door = main.get("./admin/[...page].tsx") ?? [];
  const inside = entries([...admin.keys()]).map(({ key, re }) => [re.source.replace("^\\/", "^\\/admin\\/").replace("^\\/admin\\/\\/?$", "^\\/admin\\/?$"), [...new Set([...door, ...admin.get(key)])]]);
  return [...inside, ...entries([...main.keys()]).map(({ key, re }) => [re.source, main.get(key)])];
}
