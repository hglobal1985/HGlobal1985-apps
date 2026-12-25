/** 從打包好的入口檔讀出「哪一個網址要下載哪些程式檔」，讓伺服器在網頁裡就先叫瀏覽器去抓，不用一個等一個。 */
import { entries } from "../src/shell/match.ts";

/** 回傳 [網址的比對式, 檔案網址[]][]，越明確的越前面。 */
export function pagesMap(entry) {
  const at = entry.indexOf('"./(tabs)/home.tsx":{');
  const from = entry.lastIndexOf("__d(", at);
  const to = entry.indexOf("\n__d(", at);
  const text = entry.slice(from, to < 0 ? undefined : to);
  // 前半：每個檔是第幾號；後半：第幾號要下載哪些檔。
  const num = new Map([...text.matchAll(/"(\.\/[^"]+\.[jt]sx?)":\{enumerable:!0,get:\(\)=>r\(d\[\d+\]\)\(d\[(\d+)\],d\.paths\)\}/g)].map((m) => [m[1], Number(m[2])]));
  const tail = /\},\d+,(\{.*\})\);\s*$/s.exec(text);
  if (at < 0 || !num.size || !tail) throw new Error("看不懂打包結果：Expo 換了寫法，請修 apps/app/scripts/pages-map.mjs");
  const deps = JSON.parse(tail[1].replace(/([{,])(\d+|paths):/g, '$1"$2":'));
  return entries([...num.keys()]).map(({ key, re }) => [re.source, deps.paths?.[String(deps[String(num.get(key))])] ?? []]);
}
