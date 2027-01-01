/** 從打包好的程式讀出「哪一個網址要下載哪些程式檔」，讓伺服器在網頁裡就先叫瀏覽器去抓，不用一個等一個。 */
import { entries } from "../src/shell/match.ts";

const CHANGED = "看不懂打包結果：Expo 換了寫法，請修 apps/app/scripts/pages-map.mjs";
/** 第 at 個字所在的那一段程式，和「第幾號要下載哪些檔」。 */
function segment(text, at) {
  const to = text.indexOf("\n__d(", at);
  const part = text.slice(text.lastIndexOf("__d(", at), to < 0 ? undefined : to);
  // 每一段的尾巴是「},這一段的編號,{"0":用到的第 0 個是誰,…}」，一包的最後一段後面還接著 Expo 自己的一行。
  const tail = /\},\d+,(\{"?0"?:\d.*?\})\);(?:\n|$)/s.exec(part);
  if (!tail) throw new Error(CHANGED);
  const deps = JSON.parse(tail[1].replace(/([{,])(\d+|paths):/g, '$1"$2":'));
  return { part, files: (n) => deps.paths?.[String(deps[n])] ?? [] };
}
/** 登記著某一個路由檔的那一段：{ 路由檔 → 要下載哪些檔 }；沒有就回 null。 */
function filesIn(text, mark) {
  const at = text.indexOf(`"${mark}":{`);
  if (at < 0) return null;
  const { part, files } = segment(text, at);
  const list = [...part.matchAll(/"(\.\/[^"]+\.[jt]sx?)":\{enumerable:!0,get:\(\)=>r\(d\[\d+\]\)\(d\[(\d+)\],d\.paths\)\}/g)];
  if (!list.length) throw new Error(CHANGED);
  return new Map(list.map(([, key, n]) => [key, files(n)]));
}
/** 頁面裡面再分開下載的那幾塊（lazyPart）各要哪些檔：{ 名字 → 檔 }。mark＝那一段才有的寫法。 */
function partsIn(texts, mark) {
  const text = texts.find((x) => mark.test(x));
  if (!text) throw new Error(CHANGED);
  const { part, files } = segment(text, text.search(mark));
  return Object.fromEntries([...part.matchAll(/(\w+):(?:\(0,\w+\.\w+\)|\w+)\(\(\)=>r\(d\[\d+\]\)\(d\[(\d+)\],d\.paths\)/g)].map(([, key, n]) => [key, files(n)]));
}
/** 短網址（/013/5、/TW1234567…）要伺服器查過才知道是哪一種頁：每一種各要哪些檔（src/shell/short.tsx）。 */
export const kindsMap = (chunks) => partsIn(chunks, /\blocker:\w+\(\(\)=>r\(d\[/);
/** 風景款（packages/skins/scenic/app/make.tsx）的每一塊畫面放在同一包：那一段裡，短影音外框以外要下載的就是它。 */
function scenicView(chunks) {
  const mark = /\bid:\w+\.id,name:\w+,kind:"holiday"/;
  const text = chunks.find((x) => mark.test(x));
  if (!text) throw new Error(CHANGED);
  const { part, files } = segment(text, text.search(mark));
  const list = [...part.replace(/\breels:[^{}]*?d\.paths\)/g, "").matchAll(/r\(d\[\d+\]\)\(d\[(\d+)\],d\.paths\)/g)].flatMap(([, n]) => files(n));
  if (!list.length) throw new Error(CHANGED);
  return { home: list };
}
/** 別款佈景要先抓的檔：那一款自己的，加上首頁先看到的三塊。own＝自己有做 App 畫面的；其他的自動套色，三塊用經典校園的。scenic＝照風景款做的。 */
export function skinsMap(entry, chunks, ids, own, scenic = []) {
  /** 佈景名單（packages/kit/src/skin/registry.ts）裡的那一行：只有一款時，壓縮過的寫法會多包一層。 */
  const line = (key) => {
    const mark = new RegExp(`\\b${key}:[^,;]{0,12}\\(\\)=>r\\(d\\[\\d+\\]\\)\\(d\\[(\\d+)\\],d\\.paths\\)`);
    const at = entry.search(mark);
    if (at < 0) throw new Error(CHANGED);
    return segment(entry, at).files(Number(mark.exec(entry)[1]));
  };
  return Object.fromEntries(ids.map((id) => {
    const parts = scenic.includes(id) ? scenicView(chunks) : own.includes(id) ? partsIn(chunks, new RegExp(`\\bid:"${id}",name:[^}]{1,120}slogan:`)) : partsIn([entry], /\bid:"classic"/);
    return [id, [...new Set([...line(own.includes(id) ? id : "auto"), ...(parts.home ?? []), ...(parts.today ?? [])])]];
  }));
}
/** 回傳 [網址的比對式, 檔案網址[]][]，越明確的越前面。entry＝第一包；chunks＝其他每一包（後台的頁登記在其中一包，見 features/admin/pages.tsx）。 */
export function pagesMap(entry, chunks) {
  const main = filesIn(entry, "./(tabs)/home.tsx");
  if (!main) throw new Error("第一包裡找不到頁面名單，請修 apps/app/scripts/pages-map.mjs");
  const admin = chunks.map((x) => filesIn(x, "./backups/[day].tsx")).find(Boolean);
  if (!admin) throw new Error("找不到後台頁面的名單，請修 apps/app/scripts/pages-map.mjs");
  const door = main.get("./admin/[...page].tsx") ?? [];
  const inside = entries([...admin.keys()]).map(({ key, re }) => [re.source.replace("^\\/", "^\\/admin\\/").replace("^\\/admin\\/\\/?$", "^\\/admin\\/?$"), [...new Set([...door, ...admin.get(key)])]]);
  // 首頁的這三塊由佈景畫，另外下載。
  const skin = partsIn([entry], /\bid:"classic"/);
  main.set("./(tabs)/home.tsx", [...new Set([...(main.get("./(tabs)/home.tsx") ?? []), ...skin.home, ...skin.today])]);
  return [...inside, ...entries([...main.keys()]).map(({ key, re }) => [re.source, main.get(key)])];
}
