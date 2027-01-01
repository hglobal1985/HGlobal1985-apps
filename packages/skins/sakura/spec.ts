import { type Scenic, tile } from "../scenic/spec.ts";
import { wrap } from "../wrap.ts";

const FIVE = [0, 72, 144, 216, 288];
const bloom = (a: string, b: string): string => wrap(24, 24, `<g transform="translate(12 12)">${FIVE.map((r) => `<path d="M0 0C-4.500-2.500-5.600-7.600-2.200-10.600L0-9L2.200-10.600C5.600-7.600 4.500-2.500 0 0Z" fill="${a}" transform="rotate(${r})"/>`).join("")}<circle r="2" fill="${b}"/>${FIVE.map((r) => `<circle cy="-4.200" r=".8" fill="#F6C24A" transform="rotate(${r + 36})"/>`).join("")}</g>`);
const petal = (a: string, b: string, r: number): string => wrap(24, 24, `<g transform="translate(12 12) rotate(${r})"><path d="M0 9C-8 5-9-4-3.600-9L0-6.500L3.600-9C9-4 8 5 0 9Z" fill="${a}"/><path d="M0 9C-3 4-3-3 0-6.500L3.600-9C9-4 8 5 0 9Z" fill="${b}" opacity=".6"/></g>`);
const PINK = bloom("#FFB6CC", "#D4507C"), PALE = bloom("#FFEAF1", "#E06A92");
const TRAIN = wrap(32, 32, '<path d="M5 29h22l-2-4H7z" fill="#3A3740"/><path d="M6 26V12C6 5 10 3 16 3s10 2 10 9v14z" fill="#CF2E2A"/><path d="M6 12C6 5 10 3 16 3s10 2 10 9l-2 0C24 7 21 5 16 5S8 7 8 12z" fill="#F7E6C4"/><path d="M8.500 13c0-4 2-5 6.500-5.300V14H8.500zm15 0c0-4-2-5-6.500-5.300V14h6.500z" fill="#A9DCEE"/><path d="M6 16h20v2.600H6z" fill="#F7E6C4"/><circle cx="10" cy="22" r="2.300" fill="#FFF3B8"/><circle cx="22" cy="22" r="2.300" fill="#FFF3B8"/><circle cx="16" cy="17.300" r="3" fill="#FFB9CE" stroke="#E0A93C" stroke-width=".8"/>');
const TUNNEL = wrap(32, 36, `<path d="M15 34V20h3v14z" fill="#6B4438"/><path d="M16 26l-6-6M17 24l6-7" stroke="#6B4438" stroke-width="2"/>${[[9, 15, 7], [22, 14, 7.500], [15.500, 9, 8], [12, 19, 5], [22, 20, 5]].map(([x, y, r], i) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${["#F2A6BF", "#F7B8CC", "#FBD0DE", "#F2A6BF", "#F7B8CC"][i]}"/>`).join("")}${[[9, 12], [16, 6], [23, 12], [14, 15], [21, 19]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.500" fill="#fff"/>`).join("")}`);
const small = (x: number, y: number, s: number, c: string): string => `<g transform="translate(${x} ${y}) scale(${s})">${FIVE.map((r) => `<ellipse cy="-4" rx="2.800" ry="4" fill="${c}" transform="rotate(${r})"/>`).join("")}<circle r="1.600" fill="#F6C24A"/></g>`;

/** 三月「櫻花春遊」：阿里山的櫻花隧道，紅色小火車開過來。風景在 scene.mjs。 */
export const SPEC: Scenic = {
  id: "sakura",
  title: "櫻花春遊",
  v: 1,
  ink: "#FFFFFF",
  shade: "0 2px 8px rgba(20,80,120,.65),0 0 3px rgba(20,80,120,.7)",
  ground: "#8DBB66",
  tag: ["rgba(155,36,80,.82)", "#FFFFFF"],
  bits: [PINK, petal("#FFC9DA", "#F08FB0", 20), PALE, petal("#FFE1EA", "#F4A3BE", -30)],
  air: { way: "fall", n: 9, size: [9, 17], day: 0.7, night: 0.5, use: [1, 3, 1, 3, 0] },
  lace: tile(96, 12, `<path d="M0 1.500Q24 9 48 1.500T96 1.500" stroke="#FFD3DF" stroke-width="1.500" fill="none" opacity=".8"/>${small(24, 6, 0.62, "#FFE3EC")}${small(72, 6, 0.62, "#FFFFFF")}${small(48, 2.500, 0.42, "#FFB6CC")}`),
  hang: tile(90, 20, `<path d="M0 5Q22 13 45 5T90 5" fill="none" stroke="#8A5B4A" stroke-width="1.600"/><path d="M14 8q5-7 11-5q-3 7-11 5M58 8q5-7 11-5q-3 7-11 5" fill="#9CC46C"/>${small(8, 8, 0.9, "#F9B4CA")}${small(32, 11, 0.72, "#FBC9D8")}${small(52, 7, 1, "#F39CB8")}${small(78, 10, 0.8, "#FBC9D8")}`),
  pin: PALE,
  walker: TRAIN,
  goal: TUNNEL,
  bar: "#F29BB8",
  badge: PINK,
  chat: { light: ["#CFE8F4", "#FFEFF4"], dark: ["#1A1320", "#2C1826"] },
  deep: "linear-gradient(#5E1634,#9B2450 62%,#B8426C)",
  actors: [{ name: "train", box: [134, 52, 100, 132], move: "vshake" }],
  toys: [
    { label: "按小火車，汽笛會響", box: [134, 66, 100, 116], sound: [{ from: 311, len: 0.5, type: "triangle", gain: 0.07 }, { from: 392, len: 0.5, type: "triangle", gain: 0.06 }, { from: 311, at: 0.62, len: 0.8, type: "triangle", gain: 0.07 }, { from: 392, at: 0.62, len: 0.8, type: "triangle", gain: 0.06 }], act: "jump", who: 0 },
    { label: "搖一搖左邊的櫻花樹", box: [6, 40, 120, 130], sound: [{ from: 880, len: 0.3, type: "triangle", gain: 0.04 }, { from: 988, at: 0.1, len: 0.3, type: "triangle", gain: 0.04 }, { from: 1318, at: 0.2, len: 0.5, type: "triangle", gain: 0.04 }], act: "rain" },
    { label: "搖一搖右邊的櫻花樹", box: [242, 40, 120, 130], sound: [{ from: 1318, len: 0.3, type: "triangle", gain: 0.04 }, { from: 988, at: 0.1, len: 0.3, type: "triangle", gain: 0.04 }, { from: 880, at: 0.2, len: 0.5, type: "triangle", gain: 0.04 }], act: "rain" },
  ],
};
