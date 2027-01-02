/* global document, Image */
/**
 * 風景款的圖檔：每一款把風景畫在自己的 scene.mjs（向量圖），這裡拍成圖檔存到 apps/app/public/skins/<代號>/。
 *   node --no-warnings packages/skins/<代號>/art.mjs            全部重做
 *   node --no-warnings packages/skins/<代號>/art.mjs gate home  只做名字裡有這幾個字的
 * 換過圖，那一款 spec.ts 的 v 要加 1（手機會把舊圖記很久）。桌面圖示一定留著原本的書本幼苗，只加小裝飾（杜杜龍 2026-12-27）。
 *
 * scene.mjs 給：gate（390×624）、back（358×194，只有背景，會左右翻面往兩邊接）、main（同一張畫布，不會動的主角）、acts（會動的：名字 → 圖，畫布就是 spec.actors 的寬高）、
 * plant（100×122，根在最下面中間）、plot（358×143）、card（320×200，靠右，左邊會淡出）、high（更高的天空裡的雲，-120～0，可以不給）、skyTop（天空最上面的顏色）、low（最下面地面的顏色）、menu（LINE 選單的圓圈、字、底）。
 */
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)(`${execSync("npm root -g").toString().trim()}/playwright`);
const PUB = join(dirname(fileURLToPath(import.meta.url)), "../../../apps/app/public");
const data = (name) => `data:image/${name.endsWith("jpg") ? "jpeg" : "png"};base64,${readFileSync(join(PUB, name)).toString("base64")}`;
const at = (svg, css) => `<div style="position:absolute;${css}">${svg.replace(/<svg /, '<svg style="display:block;width:100%;height:100%;overflow:visible" ')}</div>`;
const body = (w, h, css, inside) => `<body style="margin:0;width:${w}px;height:${h}px;position:relative;overflow:hidden;${css}">${inside}</body>`;
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** 一整片風景：把 358 寬的那一塊左右翻面一直接下去，接縫一定對得上。who＝要不要放主角、會動的。 */
function wide(x, s, [l, t, w, h], who = { main: true, acts: true }, css = "") {
  // 上面多留 120：樹梢、屋頂高過 0 的地方，畫高一點的圖才不會被切平。先墊一層往右一點點的，接縫才不會透出細細的白線。
  const from = Math.floor(l / 358);
  const cell = (i, dx) => `<svg x="${i * 358 + dx}" y="-120" width="358" height="314" viewBox="0 -120 358 314"><rect y="-120" width="358" height="121" fill="${s.skyTop}"/>${i % 2 ? `<g transform="translate(358) scale(-1 1)">${s.back}</g>` : s.back}</svg>`;
  const all = Array.from({ length: Math.ceil((l + w) / 358) - from }, (_, k) => from + k);
  const cells = [0.8, 0].flatMap((dx) => all.map((i) => cell(i, dx)));
  const acts = who.acts ? (x.actors ?? []).filter((a) => s.acts?.[a.name]).map((a) => `<svg x="${a.box[0]}" y="${a.box[1]}" width="${a.box[2]}" height="${a.box[3]}" viewBox="0 0 ${a.box[2]} ${a.box[3]}" overflow="visible">${s.acts[a.name]}</svg>`).join("") : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${l} ${t} ${w} ${h}" preserveAspectRatio="xMidYMax slice" style="position:absolute;left:0;top:0;width:100%;height:100%;${css}"><rect x="${l - 5}" y="-500" width="${w + 10}" height="501" fill="${s.skyTop}"/><rect x="${l - 5}" y="193" width="${w + 10}" height="400" fill="${s.low}"/>${cells.join("")}${s.high ?? ""}${who.main ? (s.sides ?? "") + s.main : ""}${acts}</svg>`;
}
const plain = (vw, vh, inner, css = "") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vw} ${vh}" style="position:absolute;left:0;top:0;width:100%;height:100%;${css}">${inner}</svg>`;

export async function make(x, s) {
  const OUT = join(PUB, "skins", x.id);
  mkdirSync(OUT, { recursive: true });
  const only = process.argv.slice(2);
  const browser = await chromium.launch();
  const sizes = [];
  async function shot(name, html, w, h, { scale = 1, q = 80, keep } = {}) {
    if (!keep && only.length && !only.some((o) => name.includes(o))) return null;
    const page = await browser.newPage({ viewport: { width: Math.round(w), height: Math.round(h) }, deviceScaleFactor: scale });
    await page.setContent(`<!DOCTYPE html><html>${html}</html>`);
    if (html.includes("<canvas")) await page.waitForFunction(() => document.title === "好了");
    await page.waitForTimeout(150);
    let out = await page.screenshot({ omitBackground: true, ...(name.endsWith("jpg") ? { type: "jpeg", quality: 84, omitBackground: false } : {}) });
    if (name.endsWith("webp")) {
      const url = await page.evaluate(async ([png, quality]) => { const i = new Image(); i.src = `data:image/png;base64,${png}`; await i.decode(); const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; c.getContext("2d").drawImage(i, 0, 0); return c.toDataURL("image/webp", quality); }, [out.toString("base64"), q / 100]);
      out = Buffer.from(url.split(",")[1], "base64");
    }
    await page.close();
    if (!keep) { writeFileSync(join(OUT, name), out); sizes.push(`${name} ${Math.round(out.length / 1024)}K`); }
    return out;
  }
  const bit = (i) => x.bits[i % x.bits.length];
  const jobs = [
    () => shot("gate.webp", body(390, 624, "", plain(390, 624, s.gate)), 390, 624, { scale: 2.6, q: 78 }),
    () => shot("gate-wide.webp", body(1000, 530, "", s.gateWide ?? wide(x, s, [179 - 240, 194 - 254, 480, 254])), 1000, 530, { scale: 1.8, q: 76 }),
    () => shot("home.webp", body(440, 196, "", wide(x, s, [179 - 220, -1, 440, 196], { main: true })), 440, 196, { scale: 2.5, q: 80 }),
    () => shot("home-wide.webp", body(1200, 196, "", wide(x, s, [179 - 600, -1, 1200, 196], { main: true })), 1200, 196, { scale: 1.6, q: 78 }),
    () => shot("plot.webp", body(358, 143, "", plain(358, 143, s.plot)), 358, 143, { scale: 2.5, q: 76 }),
    () => shot("plant.webp", body(100, 122, "", plain(100, 122, s.plant)), 100, 122, { scale: 3, q: 86 }),
    // 左邊和上面淡出：接在卡片自己的底色上，白字才看得清楚。
    () => shot("card.webp", body(320, 200, "", plain(320, 200, s.card, "mask-image:linear-gradient(90deg,#0000,#000 46%),linear-gradient(#0000,#000 34%);mask-composite:intersect")), 320, 200, { scale: 2.5, q: 80 }),
    () => shot("cover-l.webp", body(320, 180, "", wide(x, s, s.cover ?? [-339, 14, 320, 180], {})), 320, 180, { scale: 1.6, q: 74 }),
    () => shot("cover-d.webp", body(320, 180, "background:#0A1230", wide(x, s, s.cover ?? [-339, 14, 320, 180], {}, `filter:brightness(${s.night ? 0.8 : 0.46}) saturate(.85);opacity:.9`)), 320, 180, { scale: 1.6, q: 74 }),
    () => shot("chat.webp", body(560, 112, "", wide(x, s, [-100, 82, 560, 112], { main: true }, "-webkit-mask-image:linear-gradient(#0000,#000 62%)")), 560, 112, { scale: 2, q: 68 }),
    ...Object.entries(s.acts ?? {}).map(([name, svg]) => () => { const { box } = x.actors.find((a) => a.name === name); return shot(`act-${name}.webp`, body(box[2], box[3], "", plain(box[2], box[3], svg)), box[2], box[3], { scale: 3, q: 84 }); }),
    () => shot("mail-top.jpg", body(1200, 300, "", wide(x, s, [179 - 388, 0, 776, 194])), 1200, 300),
    () => shot("share-card.jpg", body(1200, 630, "", `${wide(x, s, [179 - (s.shareAt ?? 325), 194 - 247, 470, 247])}<div style="position:absolute;left:20px;top:70px;width:520px;height:520px;border-radius:50%;background:radial-gradient(#fffc,#fff0 70%)"></div><img src="${data("icon-512.png")}" style="position:absolute;left:112px;top:150px;width:330px;height:330px;filter:drop-shadow(0 16px 26px #0007)">${at(bit(0), "left:84px;top:120px;width:84px;height:84px")}${at(bit(1), "left:392px;top:420px;width:72px;height:72px")}`), 1200, 630),
    () => shot("line-menu.png", menu("line-menu.png"), 2500, 843),
    () => shot("line-menu-bound.png", menu("line-menu-bound.png"), 2500, 843),
    icons,
  ];
  /** 圖示：原圖＋角落幾個小東西。pad＝Android 會裁成圓形的那一張，裝飾往裡面收。 */
  const icon = (src, pad) => body(512, 512, "background:transparent", `<img src="${data(src)}" style="position:absolute;inset:0;width:512px;height:512px"><div style="position:absolute;inset:0;overflow:hidden;border-radius:${src === "icon-512.png" ? "135px" : "0"}">${at(bit(0), `right:${34 + pad * 0.7}px;top:${34 + pad * 0.7}px;width:104px;height:104px`)}${at(bit(1), `left:${40 + pad * 0.7}px;top:${44 + pad * 0.7}px;width:78px;height:78px`)}${at(bit(2), `left:${210}px;top:${14 + pad * 0.55}px;width:52px;height:52px`)}</div>${at(s.stamp ?? x.badge, `right:${30 + pad * 0.6}px;bottom:${28 + pad * 0.6}px;width:132px;height:132px;filter:drop-shadow(0 3px 5px #0006)`)}`);
  async function icons() {
    if (only.length && !only.some((o) => "icon".includes(o))) return;
    const small = (name, png, size) => shot(name, `<body style="margin:0;background:transparent"><img src="data:image/png;base64,${png.toString("base64")}" style="display:block;width:${size}px;height:${size}px"></body>`, size, size);
    const big = await shot("icon-512.png", icon("icon-512.png", 0), 512, 512);
    const flat = await shot("", icon("icon-maskable-512.png", 14), 512, 512, { keep: true });
    await Promise.all([small("icon-192.png", big, 192), small("favicon-32.png", big, 32), small("apple-touch-icon.png", flat, 180), shot("icon-maskable-512.png", icon("icon-maskable-512.png", 60), 512, 512)]);
  }
  /** LINE 選單：字和圖示照原本那兩張（文字、位置一樣），只換顏色和四周的裝飾。 */
  function menu(src) {
    const [c, ink, top, low] = s.menu;
    const dx = [417, 1250, 2083];
    const scene = wide(x, s, [179 - 420, 30, 840, 164], { main: true, acts: true }, `opacity:${s.menuSee ?? .26};top:auto;bottom:0;height:488px;-webkit-mask-image:linear-gradient(#0000,#000 60%)`);
    return body(2500, 843, `background:linear-gradient(${top},${low} 74%)`, `${scene}<canvas width="2500" height="843" style="position:absolute;left:0;top:0"></canvas>
<div style="position:absolute;left:0;top:0;width:${2500 / 3}px;height:${x.hang.h}px;transform:scale(3);transform-origin:0 0;background:url('${x.hang.src}') 0 0/${x.hang.w}px ${x.hang.h}px repeat-x"></div>
${dx.map((p, i) => at(bit(i), `left:${p - 206}px;top:132px;width:92px;height:92px`) + at(bit(i + 1), `left:${p + 122}px;top:372px;width:66px;height:66px`)).join("")}
${at(x.badge, "left:26px;bottom:22px;width:128px;height:128px")}${at(x.badge, "right:26px;bottom:22px;width:128px;height:128px;transform:scaleX(-1)")}
<script>
const C=${JSON.stringify(rgb(c))},K=${JSON.stringify(rgb(ink))},X=${JSON.stringify(dx)};const img=new Image();img.onload=()=>{const g=document.querySelector("canvas").getContext("2d",{willReadFrequently:true});g.drawImage(img,0,0);const d=g.getImageData(0,0,2500,843),p=d.data;const bg=[p[0],p[1],p[2]];
for(let i=0;i<p.length;i+=4){const y=(i/4/2500)|0,x=(i/4)%2500;const cx=X.find(c=>Math.hypot(x-c,y-300)<126);
if(cx!==undefined){const t=Math.min(1,Math.max(0,(p[i]-12)/243));for(let j=0;j<3;j++)p[i+j]=Math.round(C[j]+(255-C[j])*t);continue}
const a=Math.min(1,Math.max(0,(bg[0]-p[i])/(bg[0]-18)));for(let j=0;j<3;j++)p[i+j]=K[j];p[i+3]=X.some(c=>Math.hypot(x-c,y-300)<190)&&a<.35?0:Math.round(255*a)}
g.putImageData(d,0,0);document.title="好了"};img.src="${data(src)}"</script>`);
  }
  // 一次做四張，不要把機器塞滿。
  const queue = [...jobs];
  await Promise.all(Array.from({ length: 4 }, async () => { for (let j = queue.shift(); j; j = queue.shift()) await j(); }));
  await browser.close();
  console.log(`${x.id}：${sizes.join("、")}`);
}
