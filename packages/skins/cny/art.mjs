/* global document */
/**
 * 產生「賀新年」要用圖檔的那幾樣：桌面圖示、分享預覽圖、LINE 官方帳號的選單底圖。
 *   node --no-warnings packages/skins/cny/art.mjs          存到 apps/app/public/skins/cny/
 * 圖示一定留著原本的書本幼苗，只加小裝飾：蘋果手機加到桌面以後就不會再變，過完節也要認得出來（杜杜龍 2026-12-27）。
 */
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { COIN_BIT, PETAL, PLUM, PLUM_RED, RED_PACKET } from "./bits.ts";
import { FRET } from "./paint.ts";
import { LAMP } from "./pics.ts";
import { lambLion, lion, sheepRow, still, street } from "./scene.ts";

const { chromium } = createRequire(import.meta.url)(`${execSync("npm root -g").toString().trim()}/playwright`);
const PUB = join(dirname(fileURLToPath(import.meta.url)), "../../../apps/app/public");
const OUT = join(PUB, "skins/cny");
const data = (name) => `data:image/${name.endsWith("jpg") ? "jpeg" : "png"};base64,${readFileSync(join(PUB, name)).toString("base64")}`;
const at = (svg, css) => `<div style="position:absolute;${css}">${svg.replace(/<svg /, '<svg style="display:block;width:100%;height:100%" ')}</div>`;
const put = (svg, x, y, w, h = w, o = "") => at(svg, `left:${x}px;top:${y}px;width:${w}px;height:${h}px;${o}`);
const bar = (w, scale) => `<div style="position:absolute;left:0;top:0;width:${w / scale}px;height:${FRET.h}px;transform:scale(${scale});transform-origin:0 0;background:url('${FRET.src}') 0 0/${FRET.w}px ${FRET.h}px repeat-x"></div>`;
const svg = (box, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" preserveAspectRatio="xMidYMax slice">${body}</svg>`;
const fall = (list) => list.map(([x, y, s, turn], i) => put([PETAL, PLUM, PETAL, PLUM_RED][i % 4], x, y, s, s, `color:${i % 3 ? "#F7A8B8" : "#E2455A"};transform:rotate(${turn}deg)`)).join("");

/** 圖示：原圖＋右上角一盞燈籠、左下角一隻小羊、兩朵梅花。pad＝Android 會裁成圓形的那一張，裝飾往裡面收。 */
const icon = (src, pad) => `<body style="margin:0;width:512px;height:512px;position:relative;overflow:hidden;background:transparent"><img src="${data(src)}" style="position:absolute;inset:0;width:512px;height:512px">
<div style="position:absolute;inset:0;overflow:hidden;border-radius:${src === "icon-512.png" ? "135px" : "0"}">${put(LAMP(0), 372 - pad * 0.9, -6 + pad * 0.5, 112 - pad * 0.2, 168 - pad * 0.3)}${put(PLUM_RED, 62 + pad * 0.6, 54 + pad * 0.7, 74)}${put(PLUM, 128 + pad * 0.3, 32 + pad * 0.7, 48)}${put(PLUM, 40 + pad * 0.7, 126 + pad * 0.5, 40)}</div>
${put(svg("-50 -46 110 94", sheepRow([[0, 0, 1]])), 24 + pad * 0.8, 350 - pad * 0.7, 168 - pad * 0.3, 143 - pad * 0.3, "filter:drop-shadow(0 4px 6px #0005)")}</body>`;

const NIGHT = "linear-gradient(#2A071E,#6A1222 42%,#B3352A 74%,#F08A3E)";
/** 一整場：地平線 y、三隻小羊舉龍、舞獅、大鼓。 */
const show = { lamps: [], strings: [], dragon: { x: 92, y: 70, s: 1, n: 10 }, lambs: [0.6, 3.1, 5.6], lamb: { y: 146, s: 0.66 }, wave: 7, lion: { x: 314, y: 142, s: 0.56 }, drum: { x: 42, y: 166, s: 0.62 } };
const card = `<body style="margin:0;width:1200px;height:630px;position:relative;overflow:hidden;background:${NIGHT}">
${at(svg("-75 -65 540 283.500", `${street(-405, 795, 120, 222)}`), "left:0;top:0;width:1200px;height:630px")}
<div style="position:absolute;left:330px;top:24px;width:540px;height:540px;border-radius:50%;background:radial-gradient(#FFD66B77,#FFD66B00 70%)"></div><img src="${data("icon-512.png")}" style="position:absolute;left:432px;top:96px;width:336px;height:336px;filter:drop-shadow(0 18px 30px #000A)">
${put(LAMP(0), 60, 0, 120, 180)}${put(LAMP(1), 206, -30, 92, 138)}${put(LAMP(4), 1020, 0, 120, 180)}${put(LAMP(3), 902, -30, 92, 138)}
${at(svg("0 0 1200 300", `${sheepRow([[120, 176, 1.5], [270, 186, 1.5], [420, 176, 1.5]], lion(930, 148, 1.45))}`), "left:0;bottom:0;width:1200px;height:300px")}
${fall([[330, 60, 30, 20], [820, 70, 34, 70], [380, 300, 24, 120], [796, 340, 26, 200], [40, 250, 30, 10], [1130, 260, 28, 80]])}${put(RED_PACKET, 640, 486, 62, 88, "transform:rotate(-12deg)")}${put(RED_PACKET, 704, 500, 62, 88, "transform:rotate(14deg)")}${put(COIN_BIT, 600, 556, 44)}${bar(1200, 2.6)}</body>`;

/** 每週學習報告的信最上面那一條（寬 600 的信，兩倍大）。 */
const mail = `<body style="margin:0;width:1200px;height:300px;position:relative;overflow:hidden;background:${NIGHT}">
${at(svg("-205 0 800 200", `${street(-405, 795, 116, 200)}${still(show)}`), "left:0;bottom:0;width:1200px;height:300px")}${put(LAMP(0), 40, 0, 80, 120)}${put(LAMP(1), 150, -14, 62, 93)}${put(LAMP(4), 1080, 0, 80, 120)}${put(LAMP(3), 988, -14, 62, 93)}${bar(1200, 2.2)}</body>`;

/** LINE 選單：字和圖示照原本那兩張（文字、位置一樣），只換顏色和四周的裝飾。 */
const menu = (src) => `<body style="margin:0;width:2500px;height:843px;position:relative;overflow:hidden;background:linear-gradient(#FBDCC8,#FDF6EE 74%)">
<div style="position:absolute;inset:0;opacity:.16">${at(svg("-405 -60 1200 200", street(-405, 795, 120, 140)), "left:0;bottom:0;width:2500px;height:420px")}</div><div style="position:absolute;left:0;right:0;bottom:0;height:420px;background:linear-gradient(#FDF6EE00,#FDF6EEAA)"></div>
<canvas width="2500" height="843" style="position:absolute;left:0;top:0"></canvas>${bar(2500, 4.4)}
${[417, 1250, 2083].map((x, i) => put([PLUM_RED, PLUM, PLUM_RED][i], x - 190, 140, 92) + put([PLUM, PLUM_RED, PLUM][i], x + 128, 372, 58)).join("")}
${put(LAMP(0), 40, 46, 132, 198)}${put(LAMP(1), 2328, 46, 132, 198)}${put(svg("-50 -46 110 94", sheepRow([[0, 0, 1]])), 22, 668, 190, 162)}${put(svg("-50 -84 150 132", sheepRow([], lambLion(0, 0, 1))), 2290, 640, 200, 176, "transform:scaleX(-1)")}
<script>
const img=new Image();img.onload=()=>{const g=document.querySelector("canvas").getContext("2d",{willReadFrequently:true});g.drawImage(img,0,0);const d=g.getImageData(0,0,2500,843),p=d.data;const bg=[p[0],p[1],p[2]];
for(let i=0;i<p.length;i+=4){const y=(i/4/2500)|0,x=(i/4)%2500;const cx=[417,1250,2083].find(c=>Math.hypot(x-c,y-300)<126);
if(cx!==undefined){/* 圓圈：綠的變朱紅，裡面白色的圖照留 */const t=Math.min(1,Math.max(0,(p[i]-12)/(255-12)));p[i]=Math.round(181+74*t);p[i+1]=Math.round(35+220*t);p[i+2]=Math.round(28+227*t);continue}
const a=Math.min(1,Math.max(0,(bg[0]-p[i])/(bg[0]-18)));p[i]=74;p[i+1]=26;p[i+2]=16;p[i+3]=[417,1250,2083].some(c=>Math.hypot(x-c,y-300)<190)&&a<.35?0:Math.round(255*a)}
g.putImageData(d,0,0);document.title="好了"};img.src="${data(src)}"</script></body>`;

const browser = await chromium.launch();
async function shot(name, html, w, h, o = {}) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await page.setContent(`<!DOCTYPE html><html>${html}</html>`);
  if (html.includes("<canvas")) await page.waitForFunction(() => document.title === "好了");
  await page.waitForTimeout(200);
  const png = await page.screenshot({ omitBackground: true, ...(name.endsWith("jpg") ? { type: "jpeg", quality: 86, omitBackground: false } : {}) });
  await page.close();
  if (!o.keep) writeFileSync(join(OUT, name), png);
  return png;
}
/** 縮小：交給瀏覽器縮，邊緣才乾淨。 */
async function small(name, png, size) {
  await shot(name, `<body style="margin:0;background:transparent"><img src="data:image/png;base64,${png.toString("base64")}" style="display:block;width:${size}px;height:${size}px"></body>`, size, size);
}
const big = await shot("icon-512.png", icon("icon-512.png", 0), 512, 512);
await small("icon-192.png", big, 192);
await small("favicon-32.png", big, 32);
await shot("icon-maskable-512.png", icon("icon-maskable-512.png", 60), 512, 512);
const flat = await shot("", icon("icon-maskable-512.png", 14), 512, 512, { keep: true });
await small("apple-touch-icon.png", flat, 180);
await shot("share-card.jpg", card, 1200, 630);
await shot("mail-top.jpg", mail, 1200, 300);
await shot("line-menu.png", menu("line-menu.png"), 2500, 843);
await shot("line-menu-bound.png", menu("line-menu-bound.png"), 2500, 843);
await browser.close();
console.log(`存好了：${OUT}`);
