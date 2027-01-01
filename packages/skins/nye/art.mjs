/* global document */
/**
 * 產生「台北 101 煙火夜」要用圖檔的那幾樣：桌面圖示、分享預覽圖、LINE 官方帳號的選單底圖。
 *   node --no-warnings packages/skins/nye/art.mjs          存到 apps/app/public/skins/nye/
 * 圖示一定留著原本的書本幼苗，只加小裝飾：蘋果手機加到桌面以後就不會再變，過完節也要認得出來（杜杜龍 2026-12-27）。
 */
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { crowd, nanshan, river, skyline, tower, wheel } from "./city.ts";
import { GLITTER } from "./paint.ts";
import { BOOMS, POPPER, SPARK, SPARKLER, STARS } from "./pics.ts";

const { chromium } = createRequire(import.meta.url)(`${execSync("npm root -g").toString().trim()}/playwright`);
const PUB = join(dirname(fileURLToPath(import.meta.url)), "../../../apps/app/public");
const OUT = join(PUB, "skins/nye");
const data = (name) => `data:image/${name.endsWith("jpg") ? "jpeg" : "png"};base64,${readFileSync(join(PUB, name)).toString("base64")}`;
const at = (svg, css) => `<div style="position:absolute;${css}">${svg.replace(/<svg /, '<svg style="display:block;width:100%;height:100%" ')}</div>`;
const fire = (i, x, y, s, o = 1) => at(BOOMS[i], `left:${x - s / 2}px;top:${y - s / 2}px;width:${s}px;height:${s}px;opacity:${o}`);
const star = (x, y, s, color = "#FFF3C9", o = 1) => at(SPARK, `left:${x}px;top:${y}px;width:${s}px;height:${s}px;color:${color};opacity:${o}`);
const glitter = (w, scale) => `<div style="position:absolute;left:0;top:0;width:${w / scale}px;height:${GLITTER.h}px;transform:scale(${scale});transform-origin:0 0;background:url('${GLITTER.src}') 0 0/${GLITTER.w}px ${GLITTER.h}px repeat-x"></div>`;
/** 一整片城市：w、h＝多大，base＝地面，x＝101 站在哪裡，tall＝101 多高，hill＝山坡上的人。 */
const city = (w, h, { base, x, tall, hill, side = 1 }) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${skyline(-20, w + 20, base, tall * 0.6, tall * 0.11, "#473A80", 5, 0.26, true)}${skyline(-20, w + 20, base, tall * 0.4, tall * 0.13, "#2C2360", 47, 0.36, true)}${wheel(x - side * tall * 0.78, base - tall * 0.27, tall * 0.18, true)}${nanshan(x + side * tall * 0.23, base, tall * 0.58)}${tower(x, base, tall, true)}${skyline(-20, w + 20, base + 2, tall * 0.19, tall * 0.15, "#19123F", 93, 0.44, true)}${river(0, w, base, h - base)}${hill ? `${crowd(0, w, h - 26, hill)}<path d="M0 ${h - 30}Q${w * 0.25} ${h - 50} ${w * 0.5} ${h - 36}T${w} ${h - 34}V${h}H0z" fill="#0B0820"/>` : ""}</svg>`;

/** 圖示：原圖＋右上角一朵小煙火、左下角一支仙女棒、幾點星光。pad＝Android 會裁成圓形的那一張，裝飾往裡面收。 */
const icon = (src, pad) => `<body style="margin:0;width:512px;height:512px;position:relative;overflow:hidden;background:transparent"><img src="${data(src)}" style="position:absolute;inset:0;width:512px;height:512px">
<div style="position:absolute;inset:0;overflow:hidden;border-radius:${src === "icon-512.png" ? "135px" : "0"}">${fire(0, 404 - pad * 0.45, 112 + pad * 0.35, 176 - pad * 0.8)}${fire(1, 112 + pad * 0.45, 104 + pad * 0.5, 136 - pad * 0.7)}${star(248, 24 + pad * 0.6, 34)}${star(446 - pad * 0.8, 236, 30, "#FFD66B")}${star(34 + pad * 0.8, 224, 26, "#8FE8FF")}</div>
${at(SPARKLER, `right:${40 + pad * 0.6}px;bottom:${34 + pad * 0.6}px;width:118px;height:118px;transform:scaleX(-1);filter:drop-shadow(0 3px 5px #0006)`)}</body>`;

const NIGHT = "linear-gradient(#0B0F36,#2A2468 58%,#8A4A80)";
const card = `<body style="margin:0;width:1200px;height:630px;position:relative;overflow:hidden;background:${NIGHT}">
${at(STARS, "left:0;top:0;width:1200px;height:330px")}${fire(1, 168, 170, 300)}${fire(0, 1030, 140, 330)}${fire(2, 800, 84, 170, 0.9)}${fire(3, 392, 76, 170, 0.9)}${fire(4, 640, 60, 120, 0.7)}
${at(city(1200, 470, { base: 356, x: 940, tall: 350, hill: 1.15 }), "left:0;bottom:0;width:1200px;height:470px")}
<div style="position:absolute;left:330px;top:70px;width:460px;height:460px;border-radius:50%;background:radial-gradient(#FFD66B55,#FFD66B00 70%)"></div><img src="${data("icon-512.png")}" style="position:absolute;left:400px;top:126px;width:340px;height:340px;filter:drop-shadow(0 18px 30px #000A)">
${star(384, 110, 54)}${star(716, 420, 44, "#FFD66B")}${star(736, 150, 34, "#8FE8FF")}${glitter(1200, 2.6)}</body>`;

/** 每週學習報告的信最上面那一條（寬 600 的信，兩倍大）。 */
const mail = `<body style="margin:0;width:1200px;height:300px;position:relative;overflow:hidden;background:${NIGHT}">
${at(STARS, "left:0;top:0;width:1200px;height:200px")}${fire(1, 190, 92, 180)}${fire(0, 1000, 84, 200)}${fire(2, 780, 70, 120, 0.9)}${fire(3, 410, 62, 120, 0.9)}
${at(city(1200, 270, { base: 212, x: 600, tall: 198, hill: 0.66 }), "left:0;bottom:0;width:1200px;height:270px")}${glitter(1200, 2.2)}</body>`;

/** LINE 選單：字和圖示照原本那兩張（文字、位置一樣），只換顏色和四周的裝飾。 */
const menu = (src) => `<body style="margin:0;width:2500px;height:843px;position:relative;overflow:hidden;background:linear-gradient(#DCD5F5,#FAF8FE 74%)">
<div style="position:absolute;inset:0;opacity:.2">${at(city(2500, 420, { base: 400, x: 1665, tall: 380 }), "left:0;bottom:0;width:2500px;height:420px")}</div><div style="position:absolute;left:0;right:0;bottom:0;height:420px;background:linear-gradient(#FAF8FE00,#FAF8FEAA)"></div>
<canvas width="2500" height="843" style="position:absolute;left:0;top:0"></canvas>${glitter(2500, 4.4)}
${[417, 1250, 2083].map((x, i) => star(x - 176, 150, 76, ["#E0A21B", "#E2548A", "#2FA9CC"][i]) + star(x + 128, 372, 46, ["#E2548A", "#2FA9CC", "#E0A21B"][i])).join("")}
${at(POPPER, "left:26px;bottom:22px;width:128px;height:128px")}${at(POPPER, "right:26px;bottom:22px;width:128px;height:128px;transform:scaleX(-1)")}
<script>
const img=new Image();img.onload=()=>{const g=document.querySelector("canvas").getContext("2d",{willReadFrequently:true});g.drawImage(img,0,0);const d=g.getImageData(0,0,2500,843),p=d.data;const bg=[p[0],p[1],p[2]];
for(let i=0;i<p.length;i+=4){const y=(i/4/2500)|0,x=(i/4)%2500;const cx=[417,1250,2083].find(c=>Math.hypot(x-c,y-300)<126);
if(cx!==undefined){/* 圓圈：綠的變靛藍，裡面白色的圖照留 */const t=Math.min(1,Math.max(0,(p[i]-12)/(255-12)));p[i]=Math.round(74+181*t);p[i+1]=Math.round(62+193*t);p[i+2]=Math.round(168+87*t);continue}
const a=Math.min(1,Math.max(0,(bg[0]-p[i])/(bg[0]-18)));p[i]=30;p[i+1]=26;p[i+2]=77;p[i+3]=[417,1250,2083].some(c=>Math.hypot(x-c,y-300)<190)&&a<.35?0:Math.round(255*a)}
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
