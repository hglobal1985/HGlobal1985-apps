import { type Scenic, tile } from "../scenic/spec.ts";
import { wrap } from "../wrap.ts";

/** 日本槭的葉子：七個尖，從葉柄往外長。 */
const TIPS: readonly (readonly [number, number])[] = [[-128, 5.2], [-84, 8], [-42, 9.6], [0, 10.6], [42, 9.6], [84, 8], [128, 5.2]];
const at = (a: number, r: number): string => `${(Math.sin((a * Math.PI) / 180) * r).toFixed(1)} ${(-Math.cos((a * Math.PI) / 180) * r).toFixed(1)}`;
const SHAPE = `M0 1.600${TIPS.map(([a, l], i) => { const w = l > 7 ? 15 : 20, next = TIPS[i + 1]; return `Q${at(a - w, l * 0.62)} ${at(a, l)}Q${at(a + w, l * 0.62)} ${next ? at((a + next[0]) / 2, 3.1) : "0 1.600"}`; }).join("")}Z`;
const body = (c: string, v: string): string => `<path d="M0 1.500Q.4 6 2.200 9.500" stroke="#8A3A1C" stroke-width="1.100" fill="none" stroke-linecap="round"/><path d="${SHAPE}" fill="${c}"/><path d="${TIPS.map(([a, l]) => `M0 .8L${at(a, l * 0.76)}`).join("")}" stroke="${v}" stroke-width=".6" stroke-linecap="round"/>`;
const leaf = (c: string, v: string, r = 0): string => wrap(24, 24, `<g transform="translate(12 12.500) rotate(${r})">${body(c, v)}</g>`);
const RED = leaf("#D2351A", "#F6A45E", -14), ORANGE = leaf("#EE7A22", "#FFD08A", 22), GOLD = leaf("#F7B03A", "#FFE9AE", -30), DARK = leaf("#A82A16", "#E4804A", 40);
const acorn = wrap(24, 26, '<path d="M12 6V2" stroke="#7A4A26" stroke-width="2.200" stroke-linecap="round"/><path d="M4.500 11C4.500 19 8 23 12 25C16 23 19.500 19 19.500 11Z" fill="#D98A3C"/><path d="M8 13C8 17 9 19.500 11 21.500" stroke="#F7C98A" stroke-width="1.800" fill="none" stroke-linecap="round"/><path d="M2.500 11.500C2.500 7 7 5 12 5S21.500 7 21.500 11.500C17 13.500 7 13.500 2.500 11.500Z" fill="#8A5130"/><path d="M6 8.500L9 12M10 6.500L14 12M15 6.500L18.500 11" stroke="#B9773F" stroke-width="1"/>');
const SQUIRREL = wrap(32, 32, '<path d="M9 28C1 25 0 14 5 8C8 4.500 13 6 12 10.500C11.500 13 9 13 9 16C9 20 13 22 13 28Z" fill="#C4622A"/><path d="M8 24C4 20 4 13 7 9.500" stroke="#F0A765" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M11 29C10 21 13 17 18 16C23 17 25 23 23 29Z" fill="#D9743A"/><path d="M15 29C14.500 24 16 21 19 20.500C22 22 22.500 26 21.500 29Z" fill="#FFE6C8"/><path d="M14.500 7L15 3L18 5.500ZM22 5.500L24.500 3L25 7.500Z" fill="#C4622A"/><circle cx="20" cy="11" r="7" fill="#D9743A"/><path d="M19 15C19 12.500 27 12 26.500 14C25.500 17.500 20 18 19 15Z" fill="#FFE6C8"/><circle cx="21.500" cy="10" r="1.300" fill="#2A1712"/><circle cx="26.300" cy="12.700" r="1.100" fill="#2A1712"/><path d="M21 20L26 19" stroke="#C4622A" stroke-width="2.600" stroke-linecap="round"/><circle cx="27" cy="18.500" r="2.600" fill="#8A5130"/>');
const HUT = wrap(34, 34, '<path d="M4 18H30V32H4Z" fill="#8A5130"/><path d="M7 21H15V29H7ZM19 21H27V32H19Z" fill="#FFE09A"/><path d="M11 21V29M7 25H15M23 21V32M19 26H27" stroke="#7B3F1E" stroke-width="1"/><path d="M0 19C5 18 9 14 11 8H23C25 14 29 18 34 19L33 21.500H1Z" fill="#B93A17"/><path d="M11 8H23" stroke="#F6B73C" stroke-width="2" stroke-linecap="round"/><path d="M1 21.500H33" stroke="#F6B73C" stroke-width="1.200"/><path d="M17 6C14 4 20 3 17 0" stroke="#B9A79C" stroke-width="1.600" fill="none" stroke-linecap="round"/><path d="M2 32.500H32" stroke="#5C3020" stroke-width="2" stroke-linecap="round"/>');
const small = (x: number, y: number, s: number, r: number, c: string, v: string): string => `<g transform="translate(${x} ${y}) scale(${s}) rotate(${r})">${body(c, v)}</g>`;

/** 十一月「楓紅時節」：楓紅的山谷，紅色吊橋、瀑布，溪邊一間冒著煙的小屋。風景在 scene.mjs。 */
export const SPEC: Scenic = {
  id: "maple",
  title: "楓紅時節",
  v: 1,
  ink: "#FFFFFF",
  shade: "0 1px 3px rgba(20,50,90,.75),0 2px 12px rgba(20,50,90,.65)",
  ground: "#2B8594",
  tag: ["rgba(120,34,12,.84)", "#FFF3E2"],
  bits: [RED, ORANGE, acorn, GOLD, DARK],
  air: { way: "fall", n: 10, size: [11, 19], day: 0.66, night: 0.52, use: [0, 1, 3, 4, 1], secs: 16 },
  lace: tile(104, 14, `<path d="M0 2Q26 7 52 2T104 2" stroke="#F3A27A" stroke-width="1.100" fill="none" opacity=".7"/>${small(16, 5.500, 0.56, 165, "#FFB257", "#FFE3B4")}${small(44, 4, 0.42, 200, "#FFD27A", "#FFF0CC")}${small(68, 5.500, 0.56, 190, "#FF9A4A", "#FFD9A6")}${small(94, 4, 0.42, 160, "#FFC46A", "#FFF0CC")}`),
  hang: tile(112, 20, `<path d="M0 4Q28 11 56 4T112 4" stroke="#7A3D24" stroke-width="1.700" fill="none"/>${[[6, 7, 0.74, 170], [22, 8.500, 0.6, 205], [37, 8, 0.78, 160], [54, 6, 0.62, 190], [69, 6.500, 0.78, 175], [84, 7, 0.6, 210], [99, 6.500, 0.74, 185]].map(([x, y, s, r], i) => small(x!, y!, s!, r!, ["#D2351A", "#F7B03A", "#EE7A22", "#A82A16"][i % 4]!, "#FFD9A0")).join("")}`),
  pin: RED,
  walker: SQUIRREL,
  goal: HUT,
  bar: "#E0661F",
  badge: RED,
  chat: { light: ["#FBE3C8", "#FFF7EA"], dark: ["#1F120C", "#3A1E12"] },
  deep: "linear-gradient(#4E1808,#8A2C10 60%,#B8562A)",
  actors: [
    { svg: wrap(30, 40, '<path d="M15 38C6 30 24 24 14 15C8 9 20 7 16 1" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".62"/>'), box: [112, 40, 26, 36], move: "vsteam", secs: 5 },
    { svg: ORANGE, box: [236, 40, 15, 15], move: "vdrift", secs: 7 },
    { svg: RED, box: [164, 24, 13, 13], move: "vdrift", secs: 9, late: -3 },
    { svg: GOLD, box: [300, 78, 13, 13], move: "vdrift", secs: 8, late: -5 },
  ],
  toys: [
    { label: "按小屋，會飄出暖暖的煙", box: [56, 78, 112, 86], sound: [{ from: 294, len: 0.9, type: "triangle", gain: 0.06 }, { from: 440, at: 0.16, len: 0.9, type: "triangle", gain: 0.05 }, { from: 587, at: 0.32, len: 1.2, type: "triangle", gain: 0.045 }], act: "burst" },
    { label: "按吊橋，會搖一搖", box: [170, 112, 130, 66], sound: [{ from: 220, to: 180, len: 0.12, type: "triangle", gain: 0.08 }, { from: 247, to: 200, at: 0.2, len: 0.12, type: "triangle", gain: 0.08 }, { from: 220, to: 180, at: 0.4, len: 0.12, type: "triangle", gain: 0.08 }], act: "burst" },
    { label: "按右邊的楓樹，葉子會飄下來", box: [300, 60, 58, 120], sound: [{ from: 1319, len: 0.35, type: "triangle", gain: 0.04 }, { from: 1109, at: 0.12, len: 0.35, type: "triangle", gain: 0.04 }, { from: 880, at: 0.26, len: 0.6, type: "triangle", gain: 0.04 }], act: "rain" },
  ],
};
