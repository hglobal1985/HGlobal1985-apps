/**
 * 把共用的小程式檔併成幾包。
 * Expo 只要有兩頁用到同一小塊程式，就多切一個檔：首頁一打開要等五十幾個檔，很多不到 1 KB。網路每抓一個檔都要一趟，
 * 要等最慢的那一個到齊才能按，所以把「常常一起用」的併在一起，寧可偶爾多載一點點。
 * 併的規則：併起來省下的趟數，要比多載的東西划算；頁面自己的檔、第一包都不動。
 * 內容沒有改，只是換一個檔裝；檔名跟著裡面裝了什麼走，換版本時舊檔不會被當成新檔。
 */
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";

/** 少抓一個檔，抵得上多載幾 KB。 */
const TRIP_KB = 5;
/** 一包最大多少（壓縮後）：太大會拖住只需要其中一點點的頁。 */
const MOST_KB = 24;
/** 會員常開的頁比後台的頁重要幾倍。 */
const FRONT = 4;
const SHARED = /(?:^|\/)__shared-[^/]*\.js$/;
const LIST = /\[(?:"\/_expo\/static\/js\/web\/[^"]+\.js",?)+\]/g;
/** 每個檔最後那一句「我載完了」：併起來留一句就好。 */
const DONE = /\n?\(function\(\)\{var s=typeof document[^\n]*__expo_chunk_completion__[^\n]*/g;

const hash = (s) => createHash("sha1").update(s).digest("hex").repeat(2).slice(0, 32);
const kb = (text) => gzipSync(text, { level: 6 }).length / 1024;

/** 誰和誰該放一起。sizes＝檔 → KB；users＝[要哪些檔[], 這一處多重要][]。回傳一組一組的檔名（只有一個的不列）。 */
export function groupsOf(sizes, users, { trip = TRIP_KB, most = MOST_KB } = {}) {
  let left = [...sizes].map(([name, size]) => ({ names: [name], size, at: new Set(users.flatMap(([list], i) => (list.includes(name) ? [i] : []))) })).filter((g) => g.at.size);
  /** 併起來划算多少：一起用到的地方少一趟，只用到一邊的地方多載另一邊。 */
  const gain = (a, b) => {
    if (a.size + b.size > most) return -1;
    let n = 0;
    for (const i of a.at) n += users[i][1] * (b.at.has(i) ? trip : -b.size);
    for (const i of b.at) if (!a.at.has(i)) n -= users[i][1] * a.size;
    return n;
  };
  for (;;) {
    let best = null;
    for (let i = 0; i < left.length; i++)
      for (let j = i + 1; j < left.length; j++) {
        const n = gain(left[i], left[j]);
        if (n > (best?.n ?? 0)) best = { n, i, j };
      }
    if (!best) break;
    const [a, b] = [left[best.i], left[best.j]];
    left = left.filter((g) => g !== a && g !== b).concat({ names: [...a.names, ...b.names], size: a.size + b.size, at: new Set([...a.at, ...b.at]) });
  }
  return left.filter((g) => g.names.length > 1).map((g) => g.names.sort());
}

/** files＝{ 檔名（_expo/static/js/web/…）→ 內容 }，entry＝第一包的檔名。回傳新的一份、併了哪些、每個檔會用到哪些包。 */
export function fold(files, entry) {
  const url = (name) => `/${name}`;
  const lists = new Map([...files].map(([name, text]) => [name, [...text.matchAll(LIST)].map((m) => JSON.parse(m[0]))]));
  const shared = [...files.keys()].filter((n) => SHARED.test(n) && !lists.get(entry).some((l) => l.length === 1 && l[0] === url(n)));
  const sizes = new Map(shared.map((n) => [url(n), kb(files.get(n))]));
  const users = [...lists].flatMap(([name, all]) => all.map((l) => [l, name === entry ? FRONT : 1]));
  const to = new Map();
  const made = new Map();
  for (const names of groupsOf(sizes, users)) {
    const name = `_expo/static/js/web/__shared-0-${hash(names.join())}.js`;
    made.set(name, names.map((n) => n.slice(1)));
    for (const n of names) to.set(n, url(name));
  }
  const swap = (list) => [...new Set(list.map((n) => to.get(n) ?? n))];
  const out = new Map();
  const put = (text) => text.replace(LIST, (l) => JSON.stringify(swap(JSON.parse(l))));
  const gone = new Set([...made.values()].flat());
  for (const [name, text] of files) if (!gone.has(name)) out.set(name, put(text));
  for (const [name, names] of made) {
    const texts = names.map((n) => files.get(n));
    out.set(name, texts.map((t) => put(t.replace(DONE, "").trimEnd())).join("\n") + (DONE.exec(texts[0])?.[0] ?? "") + "\n");
    DONE.lastIndex = 0;
  }
  return { files: out, groups: [...made.values()], reach: reach(out) };
}

/** 每個檔（一路找下去）會用到哪些併起來的包：包換了，寫著它名字的檔也要換檔名，不然手機裡會留著舊的清單。 */
function reach(files) {
  const next = new Map([...files].map(([name, text]) => [name, [...new Set([...text.matchAll(LIST)].flatMap((m) => JSON.parse(m[0]).map((u) => u.slice(1))))]]));
  return (name) => {
    const seen = new Set([name]);
    for (const n of seen) for (const m of next.get(n) ?? []) seen.add(m);
    seen.delete(name);
    return [...seen].filter((n) => n.includes("/__shared-0-")).sort().join();
  };
}
