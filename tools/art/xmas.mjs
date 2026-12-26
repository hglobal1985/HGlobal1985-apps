/* global document */
/**
 * 產生「雪夜耶誕」要用圖檔的那幾樣：桌面圖示、分享預覽圖、LINE 官方帳號的選單底圖。
 *   node --no-warnings tools/art/xmas.mjs          存到 apps/app/public/skins/xmas/
 * 圖示一定留著原本的書本幼苗，只加小裝飾：蘋果手機加到桌面以後就不會再變，過完節也要認得出來（杜杜龍 2026-12-27）。
 * 以後別款佈景：照這一支再寫一支。
 */
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BOW, CANDY, FLAKE, GIFT, HAT, HOLLY, SLEIGH, SNOWMAN } from "../../packages/shared/src/skins/xmas-pics.ts";
import { LIGHTS, xmasTree } from "../../packages/shared/src/skins/xmas.ts";
import { XMAS_MOON, XMAS_STARS } from "../../packages/shared/src/skins/xmas-sky.ts";

const { chromium } = createRequire(import.meta.url)(`${execSync("npm root -g").toString().trim()}/playwright`);
const PUB = join(dirname(fileURLToPath(import.meta.url)), "../../apps/app/public");
const OUT = join(PUB, "skins/xmas");
const data = (name) => `data:image/${name.endsWith("jpg") ? "jpeg" : "png"};base64,${readFileSync(join(PUB, name)).toString("base64")}`;
const at = (svg, css) => `<div style="position:absolute;${css}">${svg.replace(/<svg /, '<svg style="display:block;width:100%;height:100%" ')}</div>`;
const tree = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="36 18 120 124">${xmasTree(5).map((x) => `<path d="${x.d}" fill="${x.fill ?? "none"}"${x.line ? ` stroke="${x.line}"` : ""}/>`).join("")}</svg>`;
/** 上緣不規則的一片雪。 */
const drift = (w, h, bumps, seed, fill = "#fff") => {
  const y = (i) => h * (0.18 + 0.5 * Math.abs(Math.sin(i * 2.3 + seed)));
  let d = `M0 ${h}V${y(0)}`;
  for (let i = 1; i <= bumps; i++) d += `Q${((i - 0.5) * w) / bumps} ${y(i) - h * 0.42} ${(i * w) / bumps} ${y(i)}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><path d="${d}V${h}z" fill="${fill}"/></svg>`;
};
const flakes = (list, color) => list.map(([x, y, s, o = 1]) => at(FLAKE, `left:${x}px;top:${y}px;width:${s}px;height:${s}px;color:${color};opacity:${o}`)).join("");
const lights = (w, scale) => `<div style="position:absolute;left:0;top:0;width:${w / scale}px;height:${LIGHTS.h}px;transform:scale(${scale});transform-origin:0 0;background:url('${LIGHTS.src}') 0 0/${LIGHTS.w}px ${LIGHTS.h}px repeat-x"></div>`;

/** 圖示：原圖＋左上角一頂帽子、下面一層雪、幾片雪花。pad＝Android 會裁成圓形的那一張，裝飾往裡面收。 */
const icon = (src, pad) => `<body style="margin:0;width:512px;height:512px;position:relative;overflow:hidden;background:transparent"><img src="${data(src)}" style="position:absolute;inset:0;width:512px;height:512px">
<div style="position:absolute;inset:0;overflow:hidden;border-radius:${src === "icon-512.png" ? "135px" : "0"}">${at(drift(512, 92, 5, 1.2, "#D8E8F3"), `left:0;bottom:${pad * 0.35}px;width:512px;height:${84 + pad * 0.3}px`)}${at(drift(512, 74, 4, 2.6), `left:0;bottom:${pad * 0.3}px;width:512px;height:62px`)}${pad ? `<div style="position:absolute;left:0;right:0;bottom:0;height:${pad * 0.32}px;background:#fff"></div>` : ""}
${flakes([[398 - pad * 0.7, 60 + pad * 0.6, 52], [330, 22 + pad * 0.7, 30, 0.85], [446 - pad * 0.9, 150, 28, 0.8], [40 + pad * 0.7, 232, 34, 0.85]], "#fff")}</div>
${at(HAT, `left:${70 + pad * 0.45}px;top:${22 + pad * 0.5}px;width:205px;height:164px;transform:rotate(-14deg);filter:drop-shadow(0 6px 8px #0006)`)}${at(HOLLY, `right:${58 + pad * 0.5}px;bottom:${30 + pad * 0.45}px;width:104px;height:68px;filter:drop-shadow(0 3px 4px #0004)`)}</body>`;

const pines = (list) => list.map(([x, b, w]) => at(tree, `left:${x}px;bottom:${b}px;width:${w}px;height:${w * 1.033}px`)).join("");
const card = `<body style="margin:0;width:1200px;height:630px;position:relative;overflow:hidden;background:linear-gradient(#0B1B30,#1B4059 58%,#3A6E92)">
${at(XMAS_STARS, "left:0;top:0;width:1200px;height:330px")}${at(XMAS_MOON, "right:80px;top:56px;width:150px;height:150px")}${at(drift(1200, 220, 4, 0.4, "#5F8BAA"), "left:0;bottom:60px;width:1200px;height:210px")}${at(drift(1200, 200, 3, 1.9, "#C9DDEB"), "left:0;bottom:0;width:1200px;height:210px")}
${pines([[-30, 96, 300], [205, 86, 210], [810, 84, 220], [955, 92, 300]])}${at(drift(1200, 150, 5, 2.4), "left:0;bottom:0;width:1200px;height:140px")}
<img src="${data("icon-512.png")}" style="position:absolute;left:414px;top:128px;width:372px;height:372px;filter:drop-shadow(0 18px 30px #0008)">${at(HAT, "left:398px;top:52px;width:190px;height:152px;transform:rotate(-16deg);filter:drop-shadow(0 8px 10px #0006)")}${at(BOW, "left:690px;top:432px;width:124px;height:91px;filter:drop-shadow(0 6px 8px #0005)")}
${at(SLEIGH, "left:70px;top:64px;width:300px;height:88px;transform:rotate(-5deg)")}${at(SNOWMAN, "left:838px;bottom:36px;width:150px;height:187px")}${at(GIFT, "left:300px;bottom:38px;width:104px;height:104px")}${at(GIFT, "left:236px;bottom:30px;width:70px;height:70px")}${at(CANDY, "left:150px;bottom:30px;width:120px;height:120px")}${at(CANDY, "left:1010px;bottom:26px;width:110px;height:110px")}
${flakes([[430, 40, 30, 0.9], [640, 70, 40, 0.9], [880, 200, 34, 0.8], [330, 210, 38, 0.8], [120, 230, 26, 0.7], [1090, 260, 36, 0.8], [760, 30, 22, 0.8], [560, 545, 26, 0.5]], "#fff")}${lights(1200, 3)}</body>`;

/** 每週學習報告的信最上面那一條（寬 600 的信，兩倍大）。 */
const mail = `<body style="margin:0;width:1200px;height:300px;position:relative;overflow:hidden;background:linear-gradient(#0B1B30,#1B4059 62%,#3A6E92)">
${at(XMAS_STARS, "left:0;top:0;width:1200px;height:200px")}${at(XMAS_MOON, "right:70px;top:34px;width:104px;height:104px")}${at(drift(1200, 120, 4, 0.4, "#5F8BAA"), "left:0;bottom:30px;width:1200px;height:104px")}
${pines([[24, 40, 168], [176, 36, 118], [872, 34, 124], [1000, 40, 172]])}${at(drift(1200, 100, 5, 2.4), "left:0;bottom:0;width:1200px;height:86px")}
${at(SLEIGH, "left:420px;top:62px;width:380px;height:111px;transform:rotate(-4deg)")}${at(SNOWMAN, "left:566px;bottom:16px;width:92px;height:115px")}${at(GIFT, "left:300px;bottom:20px;width:66px;height:66px")}${at(CANDY, "left:800px;bottom:18px;width:70px;height:70px")}
${flakes([[330, 60, 26, 0.9], [880, 70, 30, 0.8], [250, 120, 20, 0.7], [960, 150, 22, 0.7], [700, 190, 20, 0.6], [470, 200, 24, 0.7]], "#fff")}${lights(1200, 2.4)}</body>`;

/** LINE 選單：字和圖示照原本那兩張（文字、位置一樣），只換顏色和四周的裝飾。 */
const menu = (src) => `<body style="margin:0;width:2500px;height:843px;position:relative;overflow:hidden;background:linear-gradient(#DCEBF6,#F7FBFE 70%)">
${at(drift(2500, 200, 7, 0.7, "#CFE0EC"), "left:0;bottom:0;width:2500px;height:150px")}${flakes([[70, 150, 90, 0.9], [700, 190, 70, 0.9], [930, 420, 60, 0.7], [1560, 170, 84, 0.9], [2330, 210, 96, 0.9], [2230, 480, 56, 0.7], [90, 470, 56, 0.7], [1740, 500, 60, 0.7]], "#A9CBE2")}
<canvas width="2500" height="843" style="position:absolute;left:0;top:0"></canvas>
${at(drift(2500, 120, 9, 2.1), "left:0;bottom:0;width:2500px;height:84px")}${lights(2500, 5)}
${[417, 1250, 2083].map((x) => at(HAT, `left:${x - 170}px;top:112px;width:150px;height:120px;transform:rotate(-24deg)`)).join("")}
${at(GIFT, "left:30px;bottom:20px;width:120px;height:120px")}${at(SNOWMAN, "right:22px;bottom:14px;width:128px;height:160px")}${at(CANDY, "left:770px;bottom:14px;width:116px;height:116px")}${at(HOLLY, "left:1600px;bottom:26px;width:130px;height:84px")}
<script>
const img=new Image();img.onload=()=>{const g=document.querySelector("canvas").getContext("2d",{willReadFrequently:true});g.drawImage(img,0,0);const d=g.getImageData(0,0,2500,843),p=d.data;const bg=[p[0],p[1],p[2]];
for(let i=0;i<p.length;i+=4){const y=(i/4/2500)|0,x=(i/4)%2500;const cx=[417,1250,2083].find(c=>Math.hypot(x-c,y-300)<126);
if(cx!==undefined){/* 圓圈：綠的變紅，裡面白色的圖照留 */const t=Math.min(1,Math.max(0,(p[i]-12)/(255-12)));p[i]=Math.round(168+87*t);p[i+1]=Math.round(29+226*t);p[i+2]=Math.round(40+215*t);continue}
const a=Math.min(1,Math.max(0,(bg[0]-p[i])/(bg[0]-18)));p[i]=22;p[i+1]=50;p[i+2]=74;p[i+3]=[417,1250,2083].some(c=>Math.hypot(x-c,y-300)<190)&&a<.35?0:Math.round(255*a)}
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
