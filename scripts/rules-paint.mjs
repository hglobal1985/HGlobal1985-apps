/**
 * 伺服器先畫的網頁（短影音舞台、外框、引導頁）和會員中心的頁：不可以寫死有顏色的色碼，要用變數（packages/skins/vars.ts）或 tokens.ts，
 * 換佈景時才不會有一塊還是經典校園的綠（杜杜龍 2026-12-27）。黑、白、灰可以直接寫，每一款都合。
 * App 裡面（apps/app/src、packages/kit）在 rules-new.mjs 的第一條，連黑白都要用 c.…。
 */
const SERVED = /^(apps\/app\/stage\/(run|view|guide)\/|apps\/learn\/src\/|apps\/id\/src\/(?!v1\/))/;
/**
 * 真的不跟著換的，一條一條寫原因：[哪一個檔, 哪幾個顏色（不寫＝整個檔）, 為什麼]。
 * 要多加一條之前先想：換成紅色、藍色的佈景時，這個顏色留在畫面上，會不會看起來像忘了換？會，就不可以加。
 */
const FIXED = [
  [/stage\/guide\/(art|plants|gardens|door|guide)\.ts$/, null, "引導頁的花園是一張圖；別款佈景有自己的花園，或由 auto/guide.ts 換掉天空、山坡、大門"],
  [/stage\/guide\/title\.ts$/, null, "引導頁的標題是標誌的顏色在流動，標誌不換色"],
  [/stage\/guide\/style\.ts$/, ["#F7F3E8", "#FFF6D6", "#FFE36E", "245,200,66", "255,227,110"], "引導頁的光、螢火蟲、標誌的圓底"],
  [/stage\/view\/(icons|tree)\.ts$/, null, "小瓢蟲和小樹是圖"],
  [/stage\/run\/fx\.ts$/, null, "按讚飄出來的葉子是圖"],
  [/stage\/view\/promo\.ts$/, ["#F2545B", "#E07F0C", "#8E5BD0", "#2F80ED", "#E23D88", "#7CC576", "#3E9B57", "#BFE8F7", "#EAF7E1", "#14532D", "#FFD75E", "#2F9BEF"], "訪客推薦加入頁的天空、山坡、果實是圖；別款佈景在 stage.ts 整片換掉"],
  [/stage\/view\/css\.ts$/, ["#F5C842", "#1F1A00", "#E53935", "#202824", "#0B120E"], "疊在影片上的進度、讚、訂閱、字幕記號和半透明黑：影片每一支顏色都不同，固定用最看得清楚的"],
  [/stage\/view\/real\/css\.ts$/, ["#01481A", "#F5C842"], "App 圖示的底色、影片上的進度條"],
  [/id\/src\/lib\/page\.ts$/, ["#06C755", "#4285F4", "#34A853", "#FBBC05", "#EA4335"], "LINE、Google 規定的標誌和按鈕顏色"],
  [/id\/src\/members\/icons\.ts$/, null, "各家社群的標誌"],
];
const HEX = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b(?![\w-])/g;
const RGB = /rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/g;
/** 三個數字差不多＝黑白灰。 */
const plain = (v) => Math.max(...v) - Math.min(...v) <= 6;
/** 這一行裡有顏色的色碼（黑白灰、色碼以外的不算）。 */
export function paintsIn(line) {
  const hexes = [...line.matchAll(HEX)].filter((m) => !/[\w&]/.test(line[m.index - 1] ?? "")).map((m) => {
    const h = m[0].slice(1);
    const six = (h.length < 5 ? [...h.slice(0, 3)].map((x) => x + x).join("") : h.slice(0, 6)).toUpperCase();
    return { name: `#${six}`, v: [0, 2, 4].map((i) => parseInt(six.slice(i, i + 2), 16)) };
  });
  const rgbs = [...line.matchAll(RGB)].map((m) => ({ name: m.slice(1, 4).join(","), v: m.slice(1, 4).map(Number) }));
  return [...hexes, ...rgbs].filter((x) => !plain(x.v)).map((x) => x.name);
}
/** 一個檔：lines＝拿掉註解的每一行，raw＝原本的。used 記下哪些例外真的用到了。 */
export function checkPaint(f, lines, raw, used = new Set()) {
  if (!SERVED.test(f) || /(^|\/)tests?\//.test(f)) return [];
  const mine = FIXED.filter(([where]) => where.test(f));
  return lines.flatMap((line, i) => {
    if (/規矩例外/.test(raw[i]) || /規矩例外/.test(raw[i - 1] ?? "")) return [];
    return paintsIn(line).filter((name) => {
      const hit = mine.find(([, only]) => !only || only.includes(name));
      if (hit) used.add(`${hit[0]}${hit[1] ? name : ""}`);
      return !hit;
    }).map((name) => `${f}:${i + 1}：色碼 ${name} 不要寫死，用 var(--…)（packages/skins/vars.ts）或 tokens.ts，換佈景時才會跟著換`);
  });
}
/** 寫了例外，可是那個顏色早就不在了：拿掉，名單才會是真的。 */
export const staleFixed = (used) => FIXED.flatMap(([where, only]) => (only ?? [""]).filter((name) => !used.has(`${where}${name}`)).map((name) => `scripts/rules-paint.mjs：${where} 的例外${name ? ` ${name}` : ""}已經用不到了，拿掉`));
