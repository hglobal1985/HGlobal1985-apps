/**
 * 「雪夜耶誕」的引導頁：雪地裡的耶誕村，門打開是一棵亮著燈的耶誕樹，聖誕老人從天上飛過去。
 * 架構和三種花園一樣（gardens.ts 的 make），只換自己的植物、飄下來的東西和飛來飛去的。
 */
import { xmasTree } from "../../../../packages/shared/src/skins/xmas.ts";
import { XMAS_MOVES } from "../../../../packages/shared/src/skins/xmas-moves.ts";
import { SLEIGH, SNOWMAN } from "../../../../packages/shared/src/skins/xmas-pics.ts";
import { DOOR } from "./door.ts";
import { make } from "./gardens.ts";
import type { GuideSkin } from "./guide.ts";
import { mix, n1, type Plants } from "./plants.ts";

const BULBS = ["#E5484F", "#F5C842", "#4FA3DB", "#5DB383"];
const bulb = (i: number): string => BULBS[((i % 4) + 4) % 4]!;
/** 雪的顏色：亮的一面、陰影。 */
const snow = (k: Plants): [string, string] => [k.F("#FBFDFF"), k.F("#D3E0EA")];

/** 一棵積雪的樅樹：根部在原點，h＝多高；lit＝掛著燈。 */
function pine(k: Plants, h: number, lit = false): string {
  const [hi] = snow(k);
  const w = h * 0.4;
  const greens = ["#2C6B49", "#357D55", "#409162"].map(k.G);
  const part = (i: number, top: number, low: number, r: number) => {
    const y = (v: number) => n1(-h * v);
    const hem = `Q${n1(-r * 0.66)} ${n1(-h * low + 5)} ${n1(-r * 0.33)} ${n1(-h * low + 1)}Q0 ${n1(-h * low + 7)} ${n1(r * 0.33)} ${n1(-h * low + 1)}Q${n1(r * 0.66)} ${n1(-h * low + 5)} ${n1(r)} ${y(low)}`;
    return `<path d="M0 ${y(top)}Q${n1(-r * 0.3)} ${y((top + low) / 2)} ${n1(-r)} ${y(low)}${hem}Q${n1(r * 0.3)} ${y((top + low) / 2)} 0 ${y(top)}Z" fill="${greens[i]}"/><path d="M${n1(-r)} ${y(low)}${hem}L${n1(r * 0.82)} ${n1(-h * low - 4)}Q${n1(r * 0.5)} ${n1(-h * low - 1)} ${n1(r * 0.3)} ${n1(-h * low - 5)}Q0 ${n1(-h * low)} ${n1(-r * 0.3)} ${n1(-h * low - 5)}Q${n1(-r * 0.5)} ${n1(-h * low - 1)} ${n1(-r * 0.82)} ${n1(-h * low - 4)}Z" fill="${hi}"/>`;
  };
  const lamps = lit ? [[-0.5, 0.2], [0.05, 0.17], [0.55, 0.21], [-0.3, 0.42], [0.32, 0.41], [0, 0.6], [-0.12, 0.76]].map(([x, y], i) => `<circle cx="${n1(w * x!)}" cy="${n1(-h * y!)}" r="${n1(h * 0.062)}" fill="${bulb(i)}" opacity=".3"/><circle cx="${n1(w * x!)}" cy="${n1(-h * y!)}" r="${n1(h * 0.032)}" fill="${bulb(i)}"/>`).join("") : "";
  const cap = lit ? `<circle cy="${n1(-h)}" r="${n1(h * 0.09)}" fill="#F5C842" opacity=".35"/><path d="M0 ${n1(-h * 1.08)}l${n1(h * 0.025)} ${n1(h * 0.05)} ${n1(h * 0.055)} ${n1(h * 0.01)}-${n1(h * 0.04)} ${n1(h * 0.04)} ${n1(h * 0.01)} ${n1(h * 0.055)}-${n1(h * 0.05)}-${n1(h * 0.028)}-${n1(h * 0.05)} ${n1(h * 0.028)} ${n1(h * 0.01)}-${n1(h * 0.055)}-${n1(h * 0.04)}-${n1(h * 0.04)} ${n1(h * 0.055)}-${n1(h * 0.01)}Z" fill="#F5C842"/>` : "";
  return `<rect x="${n1(-h * 0.04)}" y="${n1(-h * 0.13)}" width="${n1(h * 0.08)}" height="${n1(h * 0.14)}" fill="${k.W("#7A5230")}"/>${part(0, 0.66, 0.09, w)}${part(1, 0.84, 0.36, w * 0.78)}${part(2, 1, 0.61, w * 0.55)}${lamps}${cap}<ellipse rx="${n1(w * 0.5)}" ry="${n1(h * 0.03)}" fill="${hi}"/>`;
}
const GIFTS = [["#C8303B", "#F5C842"], ["#3C7FB5", "#FFFFFF"], ["#2F8A5B", "#F5C842"], ["#F5C842", "#C8303B"]] as const;
function gift(k: Plants, i: number, w = 24): string {
  const [a, b] = GIFTS[((i % 4) + 4) % 4]!;
  const h = w * 0.82;
  return `<path d="M${-w / 2} ${-h}h${w}v${h}h${-w}z" fill="${k.F(a)}"/><path d="M${-w / 2 - 1.5} ${-h - 4}h${w + 3}v6h${-w - 3}z" fill="${k.F(mix(a, "#ffffff", 0.16))}"/><path d="M-2 ${-h - 4}h4V0h-4z" fill="${k.F(b)}"/><path d="M0 ${-h - 4}c-10-11-15-1-1 0zM0 ${-h - 4}c10-11 15-1 1 0z" fill="none" stroke="${k.F(b)}" stroke-width="2.6"/>`;
}
/** 拐杖糖：h＝多高。 */
const candy = (k: Plants, h: number): string => {
  const d = `M0 0V${-h + 9}a8 8 0 0 1 16 0v3`;
  return `<path d="${d}" fill="none" stroke="${k.F("#FFFFFF")}" stroke-width="6.5" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${k.F("#D43B45")}" stroke-width="6.5" stroke-dasharray="5 6"/>`;
};
/** 冬青叢，頂上一層雪。 */
const holly = (k: Plants): string => {
  const [hi] = snow(k);
  return `<path d="M-25 0C-32-14-24-28-12-26C-7-37 9-37 13-27C25-28 32-13 25 0Q0 7-25 0Z" fill="${k.G("#2F7A4E")}"/><path d="M-22-19C-19-28-15-27-12-26C-7-37 9-37 13-27C20-28 24-24 25-18Q18-22 13-18T0-20T-12-17T-22-19Z" fill="${hi}"/>${[[-13, -9], [-9, -12], [-10, -6], [9, -11], [13, -8], [9, -5], [0, -13]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3" fill="${k.F("#D43B45")}"/>`).join("")}`;
};
const lantern = (k: Plants): string =>
  `<circle cy="-46" r="22" fill="#F5C842" opacity=".22"/><path d="M-2.500 0V-34h5V0z" fill="${k.W("#39433D")}"/><path d="M-9-34h18l3-22h-24z" fill="#FFE59A"/><path d="M-9-34h18M-12-56h24M0-34v-22" stroke="${k.W("#39433D")}" stroke-width="2.600"/><path d="M-15-56Q0-74 15-56q-4 4-7 0-4 5-8 0-4 5-8 0-4 4-8 0z" fill="${snow(k)[0]}"/>`;
/** 雪地裡冒出來的一小堆雪。 */
const drift = (k: Plants): string => `<path d="M-13 1Q-10-9-1-8Q9-12 14 1Z" fill="${snow(k)[1]}"/><path d="M-13 0Q-9-8-1-7Q8-10 11-2Q0-4-13 0Z" fill="${snow(k)[0]}"/>`;
const man = (() => {
  // 共用的雪人是整張小圖：拿掉外框，縮成一座擺在門邊。
  const inner = SNOWMAN.replace(/^<svg[^>]*>|<\/svg>$/g, "").replace(/ data-x="[^"]*"/g, "");
  return `<g transform="translate(-30 -74) scale(.76)">${inner}</g>`;
})();
const zoom = (s: number, body: string): string => `<g transform="scale(${s})">${body}</g>`;

/** 拱門上緣的積雪。 */
const cap = (() => {
  const on = (deg: number, r: number) => `${n1(DOOR.x + Math.sin((deg * Math.PI) / 180) * r)} ${n1(DOOR.spring - Math.cos((deg * Math.PI) / 180) * r)}`;
  const steps = Array.from({ length: 21 }, (_, i) => i - 10);
  return `<path d="M${[...steps.map((i) => on(i * 7, DOOR.half + 24 - Math.abs(i) * 0.6)), ...steps.map((i) => on(-i * 7, DOOR.half + (i % 2 ? 9 : 14) + Math.abs(i) * 0.3))].join("L")}Z" fill="#F7FBFE" stroke="#F7FBFE" stroke-width="4" stroke-linejoin="round"/>`;
})();
/** 門裡的耶誕樹（最大的那一棵）。 */
const tree = `<g transform="translate(180 306) scale(.92) translate(-96 -133)">${xmasTree(5).map((x) => `<path d="${x.d}" fill="${x.fill ?? "none"}"${x.line ? ` stroke="${x.line}"` : ""}/>`).join("")}</g>`;

/** 一片六角雪花（填滿的一條路徑，中心在 6,0）。 */
const FLAKE = Array.from({ length: 6 }, (_, i) => {
  const a = (i * Math.PI) / 3;
  const at = (r: number, side: number) => `${(6 + Math.sin(a) * r + Math.cos(a) * side).toFixed(2)} ${(-Math.cos(a) * r + Math.sin(a) * side).toFixed(2)}`;
  return `M${at(0, -0.45)}L${at(6, -0.45)} ${at(6, 0.45)} ${at(0, 0.45)}ZM${at(3, 0)}L${at(4.9, 1.9)} ${at(5.5, 1.3)} ${at(3.9, 0)} ${at(5.5, -1.3)} ${at(4.9, -1.9)}Z`;
}).join("");

const garden = make(
  {
    key: "xmas",
    seed: 25,
    sky: ["#B4D3EA", "#EAF3FA"],
    night: ["#0B1B30", "#21486A"],
    hills: ["#D5E4EF", "#E4EEF6", "#F6FAFD"],
    dusk: ["#24415F", "#305478", "#3E6890"],
    frame: "#8C2A33",
    door: "#1F6B45",
    path: "#EAD9B8",
    vine: { step: 2, draw: (_, i) => `<circle r="8" fill="${bulb(i >> 1)}" opacity=".3"/><circle r="4.4" fill="${bulb(i >> 1)}"/><circle cx="-1.4" cy="-1.4" r="1.2" fill="#fff" opacity=".8"/>` },
    petals: ["#FFFFFF", "#9CC4E0", "#D8E9F5", "#FFFFFF", "#8AB8DA"],
    cap,
    sprout: tree,
    grass: drift,
    far: (k, i) => pine(k, 46 + (i % 3) * 8),
    big: (k, i) => pine(k, 118 + (i % 2) * 16, true),
    tall: (k, i) => (i % 4 === 2 ? holly(k) : pine(k, 62 + (i % 3) * 12, i % 3 === 0)),
    side: (k, i) => (i ? man : `${lantern(k)}<g transform="translate(-19 2)">${gift(k, 0, 22)}</g><g transform="translate(17 3)">${gift(k, 1, 18)}</g>`),
    main: (k, i) => (i % 4 === 1 ? candy(k, 44) : i % 4 === 3 ? holly(k) : pine(k, 50 + (i % 3) * 8, i % 2 === 0)),
    small: (k, i) => (i % 2 ? candy(k, 28) : gift(k, i >> 1, 19)),
    low: (k, i) => (i % 5 === 0 ? gift(k, i, 25) : i % 5 === 2 ? zoom(1.05, holly(k)) : i % 5 === 3 ? candy(k, 42) : pine(k, 48 + (i % 3) * 8, i % 2 === 0)),
  },
  "雪夜耶誕",
);
export const XMAS_GUIDE: GuideSkin = {
  garden,
  petal: { path: (i) => (i % 3 ? FLAKE : "M6-3a3 3 0 1 0 .01 0z"), n: 24 },
  life: (_, { w, u, sky }) => `<div class="og-san" style="top:${sky};width:${w}px"><div style="width:${n1(150 * Math.min(u, 1.5))}px;height:${n1(44 * Math.min(u, 1.5))}px">${SLEIGH}</div></div>`,
  css: `${XMAS_MOVES}
.og-go{background:#C8303B;box-shadow:0 6px 16px rgba(200,48,59,.35)}.og-go:before{border-color:#E5484F}.og-dk .og-go{background:#D43B45;color:#fff;box-shadow:0 5px 20px rgba(229,72,79,.4)}.og-dk .og-go:before{border-color:#F5C842}
.og-hd path+path{stroke:#A31D28}.og-help button{background:#C8303B}
.og-san{position:absolute;left:0;z-index:2;opacity:0}.og-run .og-san{animation:og-san 15s 2.2s linear infinite}.og-in .og-san,.og-lite .og-san{display:none}
@keyframes og-san{0%{opacity:1;transform:translate(-220px,18px) rotate(-6deg)}28%{opacity:1;transform:translate(36%,-10px) rotate(-1deg)}58%{opacity:1;transform:translate(108%,14px) rotate(5deg)}59%,100%{opacity:0;transform:translate(108%,14px)}}
.og-run .og-pt{animation-name:og-sno}@keyframes og-sno{0%{transform:none;opacity:0}8%{opacity:.95}50%{transform:translate(26px,230px)}90%{opacity:.9}100%{transform:translate(-16px,470px);opacity:0}}
.og-calm .og-san{opacity:1;transform:translate(8%,0)}`,
};
