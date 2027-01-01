/**
 * 「台北 101 煙火夜」的引導頁：門的兩邊是亮著燈的台北、101 和摩天輪，最前面一排人在看煙火，門打開是一棵小樹苗。
 * 架構和三種花園一樣（gardens.ts 的 make），只換自己的東西、飄下來的金粉和天上的煙火。
 */
import { DOOR } from "../../../apps/app/stage/guide/door.ts";
import { make } from "../../../apps/app/stage/guide/gardens.ts";
import type { GuideSkin } from "../../../apps/app/stage/guide/guide.ts";
import { n1, type Plants } from "../../../apps/app/stage/guide/plants.ts";
import { luck, nanshan, tower, wheel } from "./city.ts";
import { BOOMS, ROCKET } from "./pics.ts";

const LIT = ["#FFD58A", "#FFF0C8", "#FFC06A", "#BFE6FF"];
const WALL = ["#6A5BC0", "#574AA8", "#7C6AD0", "#4B3F98"];
/** 一棟大樓：腳底中間在原點。 */
const block = (k: Plants, w: number, h: number, i: number): string => {
  const wins = ["", "", "", ""];
  for (let y = -h + 7; y < -5; y += 9) for (let x = -w / 2 + 4; x < w / 2 - 6; x += 8) if (luck(i * 31 + x * 3 + y) > 0.35) wins[Math.floor(luck(x * 5 + y * 3 + i) * 4)] += `M${n1(x)} ${n1(y)}h4.500`;
  const top = i % 3 === 0 ? `<path d="M-1 ${-h}v-13h2v13z" fill="${k.W(WALL[i % 4]!)}"/><circle cy="${-h - 13}" r="2" fill="#FF6F6F"/>` : i % 3 === 1 ? `<path d="M${n1(-w * 0.3)} ${-h - 6}h${n1(w * 0.6)}v7h${n1(-w * 0.6)}z" fill="${k.W(WALL[i % 4]!)}"/>` : "";
  return `${top}<path d="M${-w / 2} ${-h}h${w}V0h${-w}z" fill="${k.W(WALL[i % 4]!)}"/><path d="M${n1(w * 0.18)} ${-h}H${w / 2}V0H${n1(w * 0.18)}z" fill="#0B0820" opacity=".16"/>${wins.map((d, j) => (d ? `<path d="${d}" stroke="${LIT[j]}" stroke-width="5"/>` : "")).join("")}`;
};
/** 掛著小燈的圓樹叢。 */
const bush = (k: Plants, i: number): string =>
  `<path d="M-24 0C-31-13-22-26-12-24C-7-36 9-36 13-25C25-26 31-12 24 0Q0 7-24 0Z" fill="${k.G(i % 2 ? "#3B7F55" : "#2F6B50")}"/>${[[-14, -10], [-4, -20], [7, -24], [14, -11], [1, -8]].map(([x, y], j) => `<circle cx="${x}" cy="${y}" r="4.600" fill="${["#FFD66B", "#FF8AB0", "#8FE8FF"][(i + j) % 3]}" opacity=".3"/><circle cx="${x}" cy="${y}" r="2.300" fill="${["#FFD66B", "#FF8AB0", "#8FE8FF"][(i + j) % 3]}"/>`).join("")}`;
/** 路燈。 */
const lamp = (k: Plants): string => `<circle cy="-62" r="17" fill="#FFD66B" opacity=".24"/><path d="M-2 0V-54h4V0z" fill="${k.W("#3F3678")}"/><circle cy="-62" r="8" fill="#FFF0C8"/><path d="M-9-68h18l-4-6h-10z" fill="${k.W("#3F3678")}"/>`;
/** 插在桶子裡的仙女棒。 */
const sticks = (k: Plants, s: number): string => {
  const fire = (x: number, y: number, r: number, c: string) => `<g transform="translate(${x} ${y})"><circle r="${r * 1.5}" fill="${c}" opacity=".22"/><path d="${Array.from({ length: 12 }, (_, i) => { const a = (i * Math.PI) / 6; const q = i % 2 ? r * 0.72 : r; return `M0 0L${n1(Math.cos(a) * q)} ${n1(Math.sin(a) * q)}`; }).join("")}" stroke="${c}" stroke-width="1.600" stroke-linecap="round"/><circle r="2.600" fill="#fff"/></g>`;
  return `<g transform="scale(${s})"><path d="M-6-22L-17-56M0-22L1-66M6-22L18-54" stroke="${k.W("#9A8CD8")}" stroke-width="2"/>${fire(-17, -56, 11, "#FFD66B")}${fire(1, -66, 13, "#FF8AB0")}${fire(18, -54, 11, "#8FE8FF")}<path d="M-15-26H15L11 0H-11Z" fill="${k.W("#5A4FC0")}"/><path d="M-15-26H15L14-20H-14Z" fill="#FFC94D"/></g>`;
};
const SKIN = ["#F3CBA5", "#E9B98F", "#F7D6B5"];
const COAT = ["#E2548A", "#2FA9CC", "#F0A93A", "#5A4FC0", "#3FA66B", "#D9483B"];
const HAIR = ["#2B2140", "#4A3326", "#1F1B2E"];
/** 一個看煙火的人（背影）：圍巾、外套；up＝舉手歡呼。 */
const person = (k: Plants, i: number, h: number, up: boolean): string => {
  const s = h / 60;
  const coat = k.F(COAT[i % 6]!);
  const skin = k.F(SKIN[i % 3]!);
  const arms = up
    ? `<path d="M-9-34L-17-54M9-34L17-54" stroke="${coat}" stroke-width="6.500" stroke-linecap="round"/><circle cx="-18" cy="-57" r="3.400" fill="${skin}"/><circle cx="18" cy="-57" r="3.400" fill="${skin}"/>`
    : `<path d="M-10-34Q-16-24-13-15M10-34Q16-24 13-15" stroke="${coat}" stroke-width="6.500" stroke-linecap="round" fill="none"/>`;
  return `<g transform="scale(${n1(s * 10) / 10})"><path d="M-7-14V0h5v-12h4V0h5v-14z" fill="${k.W("#2B2550")}"/>${arms}<path d="M-11-10C-13-26-10-39 0-39S13-26 11-10Q0-6-11-10Z" fill="${coat}"/><circle cy="-48" r="9" fill="${skin}"/><path d="M-9.500-46C-11-60 11-60 9.500-46Q8-40 0-40T-9.500-46Z" fill="${k.W(HAIR[i % 3]!)}"/><path d="M-9-40q9 5 18 0v4q-9 5-18 0z" fill="${k.F(["#FFC94D", "#FFFFFF", "#F0719B"][i % 3]!)}"/></g>`;
};
/** 一小把彩帶。 */
const ribbons = (i: number): string => `<path d="M-9 0q-4-7 1-10t-1-9M0 0q4-8-1-12t3-11M9 0q-3-6 1-9t0-8" stroke="${["#FFC94D", "#F0719B", "#56C4E0"][i % 3]}" stroke-width="2.600" fill="none" stroke-linecap="round"/><circle cx="-4" cy="-4" r="2" fill="#FFC94D"/><circle cx="5" cy="-5" r="2" fill="#8B78E6"/>`;
/** 拱門上緣一圈小燈。 */
const cap = Array.from({ length: 15 }, (_, i) => {
  const a = ((-84 + i * 12) * Math.PI) / 180;
  const [x, y] = [DOOR.x + Math.sin(a) * (DOOR.half + 17), DOOR.spring - Math.cos(a) * (DOOR.half + 17)];
  return `<circle cx="${n1(x)}" cy="${n1(y)}" r="7" fill="${LIT[i % 3]}" opacity=".3"/><circle cx="${n1(x)}" cy="${n1(y)}" r="3.600" fill="${["#FFD66B", "#FF8AB0", "#8FE8FF"][i % 3]}"/>`;
}).join("");

const garden = make(
  {
    key: "nye",
    seed: 31,
    sky: ["#B9B2EC", "#FBE3EA"],
    night: ["#0B0F36", "#4A3580"],
    hills: ["#CFC6F0", "#B5A9E4", "#8F82CE"],
    dusk: ["#3A3078", "#2E2566", "#211A52"],
    frame: "#3B2F78",
    door: "#5A4FC0",
    path: "#F0DDB4",
    vine: { step: 2, draw: (_, i) => `<circle r="7" fill="${["#FFD66B", "#FF8AB0", "#8FE8FF"][i % 3]}" opacity=".3"/><circle r="3.800" fill="${["#FFD66B", "#FF8AB0", "#8FE8FF"][i % 3]}"/>` },
    petals: ["#FFC94D", "#F0719B", "#56C4E0", "#FFE9A8", "#8B78E6"],
    cap,
    grass: () => ribbons(1),
    far: (k, i) => block(k, 46 + (i % 3) * 8, 62 + (i % 4) * 14, i),
    // 手機看得到的是左邊第五、右邊第六個：左邊摩天輪，右邊 101 和南山廣場。
    big: (k, i) => (i === 4 ? wheel(-12, -62, 42, true) : i === 5 ? `${nanshan(40, 0, 104)}${tower(2, 0, 188, true)}` : block(k, 62, 118 + (i % 3) * 22, i + 3)),
    tall: (k, i) => (i % 3 === 1 ? lamp(k) : bush(k, i)),
    side: (k, i) => sticks(k, i ? 0.92 : 1),
    main: (k, i) => (i % 4 === 2 ? bush(k, i) : person(k, i, 50 + (i % 3) * 6, i % 3 === 0)),
    small: (k, i) => (i % 2 ? ribbons(i) : person(k, i + 2, 34, i % 4 === 0)),
    low: (k, i) => (i % 5 === 3 ? sticks(k, 0.72) : person(k, i * 5 + 1, 60 + (i % 3) * 8, i % 3 === 1)),
  },
  "台北 101 煙火夜",
);
/** 天上的煙火：左、上（佔天空的幾成）、多大、顏色、幾秒一輪、晚幾秒。 */
const SHOTS = [[14, 24, 110, 1, 5.2, 0.4], [84, 16, 130, 0, 6, 1.6], [50, 6, 96, 2, 6.8, 3], [92, 60, 84, 3, 7.4, 4.2], [6, 66, 80, 4, 8, 2.4]] as const;
export const GUIDE: GuideSkin = {
  garden,
  petal: { path: (i) => (i % 3 ? "M6-6C6.400-2 8-.400 12 0C8 .400 6.400 2 6 6C5.600 2 4 .400 0 0C4-.400 5.600-2 6-6Z" : "M2-1h8v2.400h-8z"), n: 20 },
  life: (_, { u, sky }) => `<div class="og-fw" style="top:${sky};height:${n1(190 * u)}px">${SHOTS.map(([x, y, size, hue, secs, late]) => { const s = n1(size * Math.min(u, 1.5)); const t = `animation-duration:${secs}s;animation-delay:${late}s`; return `<div style="left:${x}%;top:${y}%"><u style="${t}">${ROCKET}</u><b style="left:${n1(-s / 2)}px;top:${n1(-s / 2)}px;width:${s}px;height:${s}px;${t}">${BOOMS[hue]}</b></div>`; }).join("")}</div>`,
  css: `
.og-go{background:#5A4FC0;box-shadow:0 6px 16px rgba(90,79,192,.4)}.og-go:before{border-color:#8B78E6}.og-dk .og-go{background:#5A4FC0;color:#fff;box-shadow:0 5px 20px rgba(139,120,230,.5)}.og-dk .og-go:before{border-color:#FFC94D}
.og-hd path+path{stroke:#5A4FC0}.og-help button{background:#5A4FC0}
.og-fw{position:absolute;left:0;right:0;z-index:0}.og-fw>div{position:absolute;bottom:0;width:0}.og-fw u,.og-fw b{position:absolute;display:block;opacity:0;text-decoration:none}.og-fw u{top:0;bottom:0;left:-2px;width:4px}.og-fw u svg{width:4px;height:40px}
.og-run .og-fw u{animation:og-up 6s linear infinite}.og-run .og-fw b{animation:og-bm 6s ease-in infinite}.og-in .og-fw,.og-lite .og-fw>div:nth-child(n+3){display:none}
@keyframes og-up{0%{transform:translate3d(0,100%,0);opacity:0}2%{opacity:1}13%{transform:none}14.5%,100%{transform:scaleY(.2);opacity:0}}
@keyframes og-bm{0%,13.5%{transform:scale(.04);opacity:0;animation-timing-function:cubic-bezier(.08,.7,.25,1)}14%{transform:scale(.06);opacity:1;animation-timing-function:cubic-bezier(.08,.7,.25,1)}34%{transform:scale(1);opacity:1}56%,100%{transform:translate3d(0,16px,0) scale(1.1);opacity:0}}
.og-calm .og-fw b{opacity:.9}`,
};
