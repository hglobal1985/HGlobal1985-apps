import { type Scenic, tile } from "../scenic/spec.ts";
import { wrap } from "../wrap.ts";

const SPARK = "M0-1C.1-.2 .2-.1 1 0C.2 .1 .1 .2 0 1C-.1 .2-.2 .1-1 0C-.2-.1-.1-.2 0-1Z";
const twinkle = (c: string): string => wrap(24, 24, `<path transform="translate(12 12) scale(11)" d="${SPARK}" fill="${c}"/>`);
const STAR_PATH = "M12 2.500C12.800 2.500 13.200 3.200 15 7.800C20 8.200 21.500 8.400 21.800 9.200C22 10 21 10.800 17.400 13.800C18.600 18.600 18.900 19.900 18.200 20.500C17.500 21 16.300 20.200 12 17.600C7.700 20.200 6.500 21 5.800 20.500C5.100 19.900 5.400 18.600 6.600 13.800C3 10.800 2 10 2.200 9.200C2.500 8.400 4 8.200 9 7.800C10.800 3.200 11.200 2.500 12 2.500Z";
const STAR = wrap(24, 24, `<path d="${STAR_PATH}" fill="#FFC857"/><path d="M12 5C12.600 7 13.500 8.800 14 9.200C15.500 9.400 17 9.500 18.500 9.800" stroke="#FFF2C4" stroke-width="1.400" fill="none" stroke-linecap="round"/>`);
const firefly = wrap(24, 24, '<circle cx="12" cy="12" r="11" fill="#FFD873" opacity=".22"/><circle cx="12" cy="12" r="6.500" fill="#FFCF5E" opacity=".45"/><circle cx="12" cy="12" r="3.400" fill="#FFF3BE"/>');
const LAMP = wrap(26, 32, '<path d="M6 11C6 2 20 2 20 11" stroke="#B5683A" stroke-width="2" fill="none"/><path d="M4 12H22L19.500 8H6.500Z" fill="#B5683A"/><rect x="6" y="12" width="14" height="14" rx="3" fill="#FFEFAE"/><path d="M13 24C8.500 21.500 10.500 17 13 14C16 17 17.500 21.500 13 24Z" fill="#FF9A33"/><rect x="3.500" y="26" width="19" height="4.500" rx="1.600" fill="#B5683A"/>');
const TENT = wrap(34, 30, '<path d="M14 4L3 26H11Z" fill="#9C4A3E"/><path d="M14 4L8 28H31Z" fill="#F59A48"/><path d="M14 4L15 28H24Z" fill="#FFE08A"/><path d="M14 4L13 28H8Z" fill="#E88238"/><path d="M14 4V1" stroke="#6B3322" stroke-width="1.800" stroke-linecap="round"/><path d="M1 28.500H33" stroke="#4C4470" stroke-width="1.800" stroke-linecap="round"/>');
const BOOT = wrap(32, 32, '<path d="M8 11H24C26 11 27 13 27 15V26C27 28 26 29 24 29H8C6 29 5 28 5 26V15C5 13 6 11 8 11Z" fill="#2F7480"/><path d="M11 11V7C11 3 21 3 21 7V11" stroke="#1F4F5E" stroke-width="2.400" fill="none"/><path d="M5 16C10 20 22 20 27 16V14C27 12 26 11 24 11H8C6 11 5 12 5 14Z" fill="#5A9C93"/><rect x="10" y="20" width="12" height="7" rx="2" fill="#F0B94B"/><rect x="14.500" y="16" width="3" height="5" rx="1" fill="#FFE08A"/><rect x="7" y="5" width="18" height="4.500" rx="2.200" fill="#E07A36"/>');
const bulb = (x: number, y: number, c: string, wire: string): string => `<circle cx="${x}" cy="${y + 5.500}" r="5.500" fill="#FFD36B" opacity=".28"/><rect x="${x - 1.300}" y="${y - 0.500}" width="2.600" height="3" fill="${wire}"/><path d="M${x} ${y + 2}c3.400 1.800 3.400 7 0 7.600c-3.400-.6-3.400-5.800 0-7.600z" fill="${c}"/>`;
const string = (wire: string, y = 2): string => `<path d="M0 ${y}Q30 ${y + 7} 60 ${y}T120 ${y}" stroke="${wire}" stroke-width="1.300" fill="none"/>${[[10, 2], [30, 3.500], [50, 2], [70, -2], [90, -3.300], [110, -2]].map(([x, d], i) => bulb(x!, y + d! * 0.9 + (i > 2 ? 0.300 : 0), ["#FFE08A", "#FFB45C", "#FFF0B8"][i % 3]!, wire)).join("")}`;

/** 八月「爸爸節快樂」：和爸爸去露營，帳篷、營火、滿天星星。風景在 scene.mjs。 */
export const SPEC: Scenic = {
  id: "camping",
  title: "爸爸節快樂",
  v: 1,
  ink: "#FFF4D6",
  shade: "0 1px 8px rgba(5,5,35,.85),0 0 3px rgba(5,5,35,.7)",
  ground: "#1A1A3A",
  tag: ["rgba(12,12,50,.72)", "#FFF4D6"],
  bits: [STAR, firefly, twinkle("#FFD77A"), LAMP],
  air: { way: "glow", n: 12, size: [9, 17], day: 0.75, night: 0.8, use: [1, 1, 2, 1, 2] },
  lace: tile(120, 15, string("#8A78B8", 1.500)),
  hang: tile(120, 20, string("#7A5A48", 4)),
  pin: STAR,
  walker: BOOT,
  goal: TENT,
  bar: "#F08A3A",
  badge: LAMP,
  nightPlot: true,
  chat: { light: ["#E4E0F2", "#FBEFE4"], dark: ["#0D0F2C", "#20204C"] },
  deep: "linear-gradient(#0E1338,#1F1F58 60%,#4A3A80)",
  actors: [
    { name: "shoot", box: [262, 12, 74, 46], move: "vshoot", secs: 9 },
    { name: "star", box: [127, 13, 18, 18], move: "vlamp", secs: 3.4 },
    { name: "star", box: [322, 66, 17, 17], move: "vlamp", secs: 2.8, late: -1.2 },
    { svg: wrap(100, 100, '<defs><radialGradient id="a"><stop offset="0" stop-color="#FFD98A" stop-opacity=".75"/><stop offset=".4" stop-color="#FF9E4A" stop-opacity=".3"/><stop offset="1" stop-color="#FF7A30" stop-opacity="0"/></radialGradient></defs><circle cx="50" cy="50" r="50" fill="url(#a)"/>'), box: [234, 108, 116, 116], move: "vlamp", secs: 1.9 },
    { svg: wrap(24, 24, '<circle cx="12" cy="12" r="6" fill="#FFC965"/>'), box: [286, 118, 5, 5], move: "vfloat", secs: 6 },
    { svg: wrap(24, 24, '<circle cx="12" cy="12" r="6" fill="#FFE08A"/>'), box: [298, 124, 4, 4], move: "vfloat", secs: 7.500, late: -3 },
  ],
  toys: [
    { label: "按營火，火花會飛起來", box: [252, 116, 82, 74], sound: [{ from: 1800, to: 500, len: 0.05, type: "triangle", gain: 0.06 }, { from: 1400, to: 300, at: 0.11, len: 0.05, type: "triangle", gain: 0.06 }, { from: 2100, to: 600, at: 0.26, len: 0.04, type: "triangle", gain: 0.05 }, { from: 1200, to: 300, at: 0.4, len: 0.06, type: "triangle", gain: 0.06 }], act: "burst" },
    { label: "按帳篷，燈會亮一下", box: [10, 96, 112, 92], sound: [{ from: 659, len: 0.8, gain: 0.05 }, { from: 988, at: 0.12, len: 0.9, gain: 0.045 }, { from: 1319, at: 0.26, len: 1.1, gain: 0.04 }], act: "burst" },
    { label: "按爸爸和孩子，星星會落下來", box: [140, 78, 108, 110], sound: [{ from: 1047, len: 0.6, gain: 0.045 }, { from: 1319, at: 0.14, len: 0.6, gain: 0.045 }, { from: 1568, at: 0.28, len: 0.6, gain: 0.045 }, { from: 2093, at: 0.42, len: 1, gain: 0.04 }], act: "rain" },
  ],
};
