import { type Scenic, tile } from "../scenic/spec.ts";
import { wrap } from "../wrap.ts";

const bubble = (c: string): string => wrap(24, 24, `<circle cx="12" cy="12" r="10" fill="#E6FBFF" fill-opacity=".34" stroke="${c}" stroke-width="1.400"/><path d="M5.800 11A6.400 6.400 0 0 1 11.400 5.600" stroke="${c}" stroke-width="2" fill="none" stroke-linecap="round"/><circle cx="16.500" cy="16" r="1.300" fill="${c}" opacity=".7"/>`);
const STAR_PATH = "M0-12C3-12 3-5 5-4S13-5 13-2 6 2 6 4 9 11 7 12 2 7 0 7-5 13-7 12-5 6-6 4-13 0-13-2-7-3-5-4-3-12 0-12Z";
const SHELL_PATH = "M-3 8L-12-2C-12-12 12-12 12-2L3 8Z";
const star = (c: string): string => wrap(28, 28, `<g transform="translate(14 14) rotate(8)"><path d="${STAR_PATH}" fill="${c}"/><path d="M0-7V-2M7-2L2-1M-7-2L-2-1M4 7L2 3M-4 7L-2 3" stroke="#FFD9C6" stroke-width="1.500" stroke-linecap="round"/></g>`);
const shell = wrap(26, 22, `<g transform="translate(13 12)"><path d="${SHELL_PATH}" fill="#FFC9BE"/><path d="M0 7V-9M-2 7L-7-7M2 7L7-7" stroke="#D98A84" stroke-width="1.300" stroke-linecap="round"/></g>`);
const BLUE = bubble("#58BFD8"), WHITE = bubble("#FFFFFF"), STARFISH = star("#FF8C6A");
const DOLPHIN = wrap(32, 32, '<path d="M2 21c3-1 5 0 6 2 2-9 9-15 17-12 3 1 4 4 6 5 1 1-1 2.500-3 2-6-1-12 0-17 5-2 2-3 3-3 6-3-2-3-5-2-7-2-1-4 0-4-1z" fill="#2C6E9E"/><path d="M30 17c-6 0-12 0-18 6 5-3 10-4 16-3 1.500 0 2-2 2-3z" fill="#F2FBFF"/><path d="M17 11c-1-4-4-6-7-6.500 1 3 0 6 1 9z" fill="#2C6E9E"/><circle cx="24.500" cy="14.500" r="1.200" fill="#14283E"/>');
const LIGHT = wrap(32, 36, '<path d="M4 34h24l-3-4H7z" fill="#7FC96A"/><path d="M11 31l2-18h6l2 18z" fill="#FDFEFE"/><path d="M12 24h8M12.700 18h6.600" stroke="#B9CFDC"/><path d="M12 13V7h8v6z" fill="#8FE0CF"/><path d="M10 13h12" stroke="#6E8C9B" stroke-width="1.800"/><path d="M11 7c1-4 3-5 5-5s4 1 5 5z" fill="#33566A"/><circle cx="16" cy="10" r="2" fill="#FFF3A8"/>');
const bit = (body: string, x: number, y: number, s: number): string => `<g transform="translate(${x} ${y}) scale(${s})">${body}</g>`;

/** 七月「夏日海洋」：墾丁的白色燈塔前，海豚一隻接一隻跳出水面。風景在 scene.mjs。 */
export const SPEC: Scenic = {
  id: "ocean",
  title: "夏日海洋",
  v: 1,
  ink: "#FFFFFF",
  shade: "0 1px 8px rgba(4,72,122,.85),0 0 3px rgba(4,72,122,.8)",
  ground: "#8FE3D8",
  tag: ["rgba(7,68,112,.78)", "#FFFFFF"],
  bits: [STARFISH, BLUE, shell, WHITE],
  air: { way: "rise", n: 10, size: [9, 20], day: 0.75, night: 0.55, use: [1] },
  lace: tile(60, 10, '<path d="M0 0H60V4q-7.500 7-15 0t-15 0t-15 0t-15 0z" fill="#4FC3D6" opacity=".75"/><path d="M0 4q7.500 7 15 0t15 0t15 0t15 0" stroke="#D8F7FA" stroke-width="1.200" fill="none" opacity=".8"/>'),
  hang: tile(100, 20, `<path d="M0 0H100V7q-6.250 8-12.500 0t-12.500 0t-12.500 0t-12.500 0t-12.500 0t-12.500 0t-12.500 0t-12.500 0z" fill="#9CDDE8"/><path d="M0 0H100V3q-6.250 7-12.500 0t-12.500 0t-12.500 0t-12.500 0t-12.500 0t-12.500 0t-12.500 0t-12.500 0z" fill="#2E9FC4"/>${bit(`<path d="${STAR_PATH}" fill="#FF8C6A"/>`, 25, 10, 0.62)}${bit(`<path d="${SHELL_PATH}" fill="#FFC9BE"/><path d="M0 7V-9M-2 7L-7-7M2 7L7-7" stroke="#D98A84" stroke-width="1.300"/>`, 75, 11, 0.62)}`),
  pin: STARFISH,
  walker: DOLPHIN,
  goal: LIGHT,
  bar: "#FF8C6A",
  badge: STARFISH,
  chat: { light: ["#CDEBF6", "#EAF9F3"], dark: ["#0B1A26", "#0E2C3A"] },
  deep: "linear-gradient(#04385C,#0A5C8C 58%,#1B7FA8)",
  actors: [
    { name: "boat", box: [138, 86, 24, 36], move: "vdrift" },
    { name: "small", box: [156, 114, 64, 50], move: "vbob", secs: 3, late: -1.2 },
    { name: "big", box: [28, 86, 130, 100], move: "vbob", secs: 3.4 },
    { name: "mid", box: [222, 126, 90, 70], move: "vbob", secs: 2.8, late: -0.8 },
  ],
  toys: [
    { label: "按海豚，會跳起來", box: [28, 90, 130, 94], sound: [{ from: 1200, to: 2100, len: 0.16, gain: 0.05 }, { from: 1500, to: 2600, at: 0.18, len: 0.16, gain: 0.05 }, { from: 2300, to: 1300, at: 0.38, len: 0.22, gain: 0.045 }], act: "jump", who: 2 },
    { label: "按燈塔，會亮起來", box: [262, 14, 70, 100], sound: [{ from: 196, len: 1, gain: 0.08 }, { from: 294, len: 1, type: "triangle", gain: 0.03 }], act: "burst" },
    { label: "按後面的小海豚", box: [160, 116, 92, 72], sound: [{ from: 1700, to: 2500, len: 0.12, gain: 0.045 }, { from: 1900, to: 2900, at: 0.14, len: 0.12, gain: 0.045 }], act: "jump", who: 3 },
  ],
};
