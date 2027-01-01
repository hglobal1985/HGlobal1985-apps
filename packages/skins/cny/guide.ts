/**
 * 「賀新年」的引導頁：門的兩邊是亮著燈的年街，三隻小羊、舞獅、大鼓、梅花樹排在門前，兩邊掛大燈籠，門打開是一棵小樹苗。
 * 架構和三種花園一樣（gardens.ts 的 make），只換自己的東西、飄下來的花瓣和天上的燈籠。
 */
import { DOOR } from "../../../apps/app/stage/guide/door.ts";
import { make } from "../../../apps/app/stage/guide/gardens.ts";
import type { GuideSkin } from "../../../apps/app/stage/guide/guide.ts";
import { n1, type Plants } from "../../../apps/app/stage/guide/plants.ts";
import { luck } from "./luck.ts";
import { DRUM, ENVELOPE } from "./big.ts";
import { LAMB } from "./pieces.ts";
import { LAMP } from "./pics.ts";
import { lamp, put, type Spot } from "./put.ts";
import { lambLion, lion } from "./scene.ts";

/** 花園一層一張圖，漸層每一層都要有；同一隻小羊一層會用好幾次，第一次寫全部、之後用指的會認不到別層，所以直接畫。 */
const draw = (...list: Spot[]): string => `<defs>${[...new Set(list.map((x) => x[0][4]))].join("")}</defs>${list.map(put).join("")}`;
/** 一間店：腳底中間在原點。 */
const shop = (k: Plants, w: number, h: number, i: number): string => {
  let d = "";
  for (const [low, tall] of [[0.06, 0.28], [0.52, 0.2]] as const) for (const q of [-0.27, 0, 0.27]) d += `M${n1(w * (q - 0.1))} ${n1(-h * (low + tall))}h${n1(w * 0.2)}v${n1(h * tall)}h${n1(-w * 0.2)}z`;
  const roof = (top: number, a: number, b: number): string => `M${-a} ${n1(top)}Q${n1(-a * 0.72)} ${n1(top + b * 0.05)} ${n1(-a * 0.52)} ${n1(top - b)}H${n1(a * 0.52)}Q${n1(a * 0.72)} ${n1(top + b * 0.05)} ${a} ${n1(top)}L${n1(a * 0.66)} ${n1(top + b * 0.25)}H${n1(-a * 0.66)}z`;
  return `<path d="M${n1(-w * 0.43)} 0V${n1(-h * 0.8)}H${n1(w * 0.43)}V0z" fill="${k.W(["#B4463A", "#9E372E", "#C25A42"][i % 3]!)}"/><path d="${d}" fill="#FFD27A"/><path d="${roof(-h * 0.4, n1(w * 0.54), h * 0.11)}${roof(-h * 0.78, n1(w * 0.58), h * 0.22)}" fill="${k.W(["#2F6462", "#3A7470", "#2C5A5E"][i % 3]!)}" stroke="#E8B54A" stroke-width="1.200"/>`;
};
/** 開滿花的梅樹。 */
const tree = (k: Plants, i: number): string => {
  const dots = Array.from({ length: 22 }, (_, j) => { const a = luck(j + i * 30) * 6.28; const r = Math.sqrt(luck(j + i * 30, 78.233)) * 24; return `<circle cx="${n1(Math.cos(a) * r)}" cy="${n1(-50 + Math.sin(a) * r * 0.78)}" r="${n1(4.5 + luck(j, 39.425) * 3)}" fill="${k.F(["#F7A8B8", "#F08CA4", "#FFD0DA", "#E2455A"][j % 4]!)}"/>`; });
  return `<path d="M-3 0Q-2-22-6-34M-3-16Q6-26 12-40M-4-24Q-12-32-18-44M0 0Q1-20 2-46" stroke="${k.W("#7A4A3A")}" stroke-width="4" fill="none" stroke-linecap="round"/>${dots.join("")}`;
};
/** 立著的燈籠柱。 */
const post = (k: Plants, i: number): string => `<path d="M-2 0V-74H16" stroke="${k.W("#7A2A20")}" stroke-width="3.600" fill="none" stroke-linecap="round"/>${draw(...lamp(14, -52, 0.72, i))}`;
/** 盆栽金桔。 */
const pot = (k: Plants, s: number): string =>
  `<g transform="scale(${s})"><ellipse cy="-44" rx="21" ry="24" fill="${k.G("#2F8A55")}"/>${Array.from({ length: 15 }, (_, j) => { const r = Math.sqrt((j + 0.5) / 15) * 18; return `<circle cx="${n1(Math.cos(j * 2.4) * r)}" cy="${n1(-44 + Math.sin(j * 2.4) * r * 1.1)}" r="3.800" fill="#FF9F2E"/>`; }).join("")}<path d="M-15-22H15L11 0H-11z" fill="#C9211D"/><path d="M-17-25H17v5H-17z" fill="#F5C04A"/></g>`;
const sheep = (s: number, flip: boolean): string => draw([LAMB, 0, -40 * s, s, flip]);
/** 拱門上緣一圈小燈籠。 */
const cap = Array.from({ length: 13 }, (_, i) => {
  const a = ((-84 + i * 14) * Math.PI) / 180;
  const [x, y] = [DOOR.x + Math.sin(a) * (DOOR.half + 17), DOOR.spring - Math.cos(a) * (DOOR.half + 17)];
  return `<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="6" ry="5" fill="#E8352A"/><path d="M${n1(x - 2.5)} ${n1(y - 5.5)}h5v1.600h-5zM${n1(x - 2.5)} ${n1(y + 4)}h5v1.600h-5z" fill="#FFD25E"/>`;
}).join("");

const garden = make(
  {
    key: "cny",
    seed: 47,
    sky: ["#F8B79A", "#FFEBD2"],
    night: ["#2A071E", "#B3352A"],
    hills: ["#F3C4A8", "#E59C7C", "#C9654A"],
    dusk: ["#6A1A22", "#541319", "#3F0E15"],
    frame: "#8E1118",
    door: "#B5231C",
    path: "#F6DDB0",
    vine: { step: 2, draw: (k, i) => `<g fill="${k.F(["#F7A8B8", "#E2455A", "#FFD0DA"][i % 3]!)}">${Array.from({ length: 5 }, (_, j) => `<circle cx="${n1(Math.cos(j * 1.257) * 3.4)}" cy="${n1(Math.sin(j * 1.257) * 3.4)}" r="2.700"/>`).join("")}</g><circle r="1.600" fill="#FFE08A"/>` },
    petals: ["#F7A8B8", "#F08CA4", "#FFD0DA", "#FFD25E", "#E2455A"],
    cap,
    grass: () => `<ellipse cx="-4" cy="-1" rx="3" ry="1.600" fill="#F7A8B8"/><ellipse cx="5" cy="1" rx="2.600" ry="1.400" fill="#E2455A"/><path d="M-1-3l4-1 1 3-4 1z" fill="#FFD25E"/>`,
    far: (k, i) => shop(k, 50 + (i % 3) * 6, 60 + (i % 4) * 9, i),
    // 手機看得到的是左邊第五、右邊第六個。
    big: (k, i) => shop(k, 92, 126 + (i % 3) * 14, i + 1),
    tall: (k, i) => (i % 2 ? post(k, i) : tree(k, i)),
    side: (k, i) => (i ? draw([DRUM, 0, -26, 0.92]) : pot(k, 1)),
    main: (k, i) => (i % 4 === 2 ? tree(k, i) : i % 4 === 1 ? draw([ENVELOPE, -5, -12, 0.7, false, -14], [ENVELOPE, 6, -11, 0.7, false, 12]) : sheep(0.62, i % 2 === 0)),
    small: (k, i) => (i % 3 === 0 ? pot(k, 0.5) : i % 3 === 1 ? draw([ENVELOPE, 0, -9, 0.56, false, 10]) : sheep(0.42, i % 2 === 0)),
    low: (k, i) => (i % 9 === 3 ? draw(...lion(0, -52, 0.62, i % 2 === 0)) : i % 9 === 6 ? draw(...lambLion(0, -34, 0.78)) : i % 3 === 1 ? tree(k, i) : i % 3 === 2 ? draw([DRUM, 0, -20, 0.66]) : sheep(0.84, i % 2 === 0)),
  },
  "賀新年",
);
/** 掛在畫面最上面的大燈籠：左（百分比）、多寬、繩子多長、哪一個字、晚幾秒。 */
const HANG = [[3, 52, 26, 0, 0], [19, 34, 6, 2, 1.3], [72, 34, 10, 3, 2.2], [85, 50, 30, 1, 3]] as const;
export const GUIDE: GuideSkin = {
  garden,
  petal: { path: (i) => (i % 4 === 3 ? "M2-2h7v4h-7z" : "M0 0C2-5 8-5 11 0C8 4 3 4 0 0Z"), n: 22 },
  life: (_, { u }) => `<div class="og-hl">${HANG.map(([x, w, cord, i, late]) => { const s = n1(w * Math.min(u, 1.5)); return `<i style="left:${x}%;width:${s}px;padding-top:${n1(cord * Math.min(u, 1.5))}px;animation-delay:-${late}s"><b style="display:block;height:${n1(s * 1.5)}px">${LAMP(i)}</b></i>`; }).join("")}</div>`,
  css: `
.og-go{background:#B5231C;box-shadow:0 6px 16px rgba(181,35,28,.4)}.og-go:before{border-color:#E4674A}.og-dk .og-go{background:#CF3D2E;color:#fff;box-shadow:0 5px 20px rgba(233,121,58,.45)}.og-dk .og-go:before{border-color:#FFC94D}
.og-hd path+path{stroke:#B5231C}.og-help button{background:#B5231C}
.og-hl{position:absolute;left:0;right:0;top:0;z-index:0}.og-hl i{position:absolute;top:0;transform-origin:50% 0;background:linear-gradient(#E8B54A,#E8B54A) 50% 0/1.500px 40px no-repeat}
.og-run .og-hl i{animation:og-cs 4.2s ease-in-out infinite}.og-in .og-hl{display:none}.og-lite .og-hl i{animation:none}
@keyframes og-cs{0%,100%{transform:rotate(-5deg)}50%{transform:rotate(5deg)}}`,
};
