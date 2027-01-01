import { type Scenic, tile } from "../scenic/spec.ts";
import { wrap } from "../wrap.ts";

const FIVE = [0, 72, 144, 216, 288];
const PLUM_BODY = `${FIVE.map((r) => `<g transform="rotate(${r})"><path d="M0-1C-6.500-3-7-10.500-2.800-11.600Q0-12.300 2.800-11.600C7-10.500 6.500-3 0-1Z" fill="#FFF3F5"/><path d="M0-1C-3.500-3-3.500-6.500 0-7.500C3.500-6.500 3.500-3 0-1Z" fill="#F29AB0"/></g>`).join("")}${FIVE.map((r) => `<circle cy="-4.200" r="1" fill="#F5C23C" transform="rotate(${r + 36})"/>`).join("")}<circle r="1.800" fill="#D8486B"/>`;
const PLUM = wrap(26, 26, `<g transform="translate(13 13.500)">${PLUM_BODY}</g>`);
const balloon = (a: string, b: string): string => wrap(26, 40, `<path d="M13 27Q17 32 13 36T13 40" stroke="${b}" stroke-width="1" fill="none" opacity=".7"/><path d="M13 27C4 21 1 16 1 11A12 11.500 0 0 1 25 11C25 16 22 21 13 27Z" fill="${a}"/><path d="M13 27C22 21 25 16 25 11A12 11.500 0 0 0 18 .6C22 9 21 19 13 27Z" fill="${b}" opacity=".5"/><path d="M10.500 29L13 26L15.500 29Z" fill="${b}"/><path d="M5.500 10Q5.500 4.500 11 3" stroke="#fff" stroke-width="2.200" stroke-linecap="round" fill="none" opacity=".8"/>`);
const ribbon = (c: string): string => wrap(24, 24, `<path d="M3 9C6 2 11 4 11 10S16 20 21 13" fill="none" stroke="${c}" stroke-width="3.400" stroke-linecap="round"/>`);
const RED = balloon("#E0263A", "#8E1020"), BLUE = balloon("#3F78E0", "#1C3E9A");
const TEN = wrap(28, 28, '<path d="M14 0L16 4L20 1.500L20.500 6L25 5.500L23.500 10L28 11.500L25 14L28 17L23.500 18L25 22.500L20.500 22L20 26.500L16 24L14 28L12 24L8 26.500L7.500 22L3 22.500L4.500 18L0 17L3 14L0 11.500L4.500 10L3 5.500L7.500 6L8 1.500L12 4Z" fill="#F7C93E"/><circle cx="14" cy="14" r="9.500" fill="#D81E34"/><path d="M6.800 14H13.200M14.800 14H21.200M10 10V18M18 10V18" stroke="#FFDD70" stroke-width="2"/>');
const DRUM = wrap(32, 32, '<path d="M4 12V24C4 29 28 29 28 24V12Z" fill="#D81E34"/><path d="M4 14L9 27M9 15L4 24M10 15.500L16 28M16 16L10 27.500M17 16L22 27M22 15.500L16 28M23 15L28 24M28 14L23 27" stroke="#FFD25E" stroke-width="1"/><path d="M4 22.500C4 28.500 28 28.500 28 22.500V25C28 30.500 4 30.500 4 25Z" fill="#2D5FD0"/><ellipse cx="16" cy="12" rx="12" ry="4.500" fill="#FFF6E4" stroke="#2D5FD0" stroke-width="2"/><path d="M6 2L15 11M26 2L17 11" stroke="#B5763A" stroke-width="2" stroke-linecap="round"/><circle cx="15.500" cy="11.500" r="1.800" fill="#fff"/><circle cx="17" cy="11" r="1.800" fill="#fff"/>');
const GATE = wrap(34, 34, '<path d="M4 10H9V34H4ZM25 10H30V34H25Z" fill="#D81E34"/><path d="M0 14V8Q17-1 34 8V14Q17 7 0 14Z" fill="#E5293F"/><path d="M0 8Q17-1 34 8M0 14Q17 7 34 14" stroke="#F7C93E" stroke-width="1.600" fill="none"/><circle cx="17" cy="8" r="5.500" fill="#F7C93E"/><circle cx="17" cy="8" r="4" fill="#D81E34"/><path d="M14 8h2.600M17.400 8H20M15.300 6.400v3.200M18.700 6.400v3.200" stroke="#FFDD70" stroke-width="1"/><path d="M11 34L14 22H20L23 34Z" fill="#F07A8A"/><circle cx="6.500" cy="15" r="2.600" fill="#F8C437"/><circle cx="27.500" cy="15" r="2.600" fill="#F8C437"/>');
const PEN = ["#F5BE2E", "#FFFFFF", "#8FB2F5"], HANG = ["#E0263A", "#F8C437", "#2D5FD0"];
const flags = (w: number, n: number, colors: readonly string[], h: number, dip: number): string => Array.from({ length: n }, (_, i) => { const u = w / n, x = i * u, y = 1.500 + Math.sin(((i + 0.5) / n) * Math.PI) * dip; return `<path d="M${(x + 1).toFixed(1)} ${y.toFixed(1)}h${(u - 2).toFixed(1)}l${(-(u - 2) / 2).toFixed(1)} ${h}z" fill="${colors[i % colors.length]}"/>`; }).join("");

/** 十月「雙十國慶」：總統府前的雙十牌樓，氣球和彩帶滿天。風景在 scene.mjs。 */
export const SPEC: Scenic = {
  id: "national",
  title: "雙十國慶",
  v: 1,
  ink: "#FFFFFF",
  shade: "0 2px 8px rgba(10,50,110,.75),0 0 3px rgba(10,50,110,.7)",
  ground: "#E9D2B2",
  tag: ["rgba(150,16,34,.88)", "#FFEFC4"],
  bits: [PLUM, RED, ribbon("#2D5FD0"), BLUE, ribbon("#F5BE2E"), ribbon("#E0263A")],
  air: { way: "fall", n: 10, size: [10, 17], day: 0.62, night: 0.5, use: [2, 4, 5, 2, 0], secs: 16 },
  lace: tile(72, 13, `<path d="M0 1.500Q36 ${1.5 + 6} 72 1.500" stroke="#FFD978" stroke-width="1" fill="none"/>${flags(72, 6, PEN, 9, 3)}`),
  hang: tile(90, 20, `<path d="M0 1Q45 11 90 1" stroke="#C81E34" stroke-width="1.200" fill="none"/>${flags(90, 6, HANG, 13, 5)}`),
  pin: PLUM,
  walker: DRUM,
  goal: GATE,
  bar: "#2D5FD0",
  badge: TEN,
  chat: { light: ["#D5ECF8", "#FFF5E4"], dark: ["#1C0E14", "#331620"] },
  deep: "linear-gradient(#5A0E1C,#9C1A2E 60%,#C23A4A)",
  actors: [
    { name: "left", box: [12, 88, 56, 104], move: "vsway", secs: 6 },
    { name: "right", box: [296, 88, 56, 104], move: "vsway", secs: 6, late: -2 },
    { name: "duo", box: [84, 46, 46, 74], move: "vbob", secs: 4 },
    { name: "pair", box: [228, 34, 46, 74], move: "vbob", secs: 4.600, late: -2 },
    { name: "dove", box: [126, 20, 34, 30], move: "vdrift", secs: 11 },
  ],
  toys: [
    { label: "按總統府，會放彩帶", box: [130, 50, 98, 130], sound: [{ from: 523, len: 0.18, type: "triangle", gain: 0.06 }, { from: 523, at: 0.2, len: 0.1, type: "triangle", gain: 0.06 }, { from: 659, at: 0.32, len: 0.18, type: "triangle", gain: 0.06 }, { from: 784, at: 0.52, len: 0.18, type: "triangle", gain: 0.06 }, { from: 1047, at: 0.72, len: 0.7, type: "triangle", gain: 0.06 }], act: "rain" },
    { label: "按左邊的氣球", box: [80, 44, 48, 60], sound: [{ from: 320, to: 900, len: 0.3, gain: 0.07 }], act: "jump", who: 2 },
    { label: "按右邊的氣球", box: [230, 32, 50, 62], sound: [{ from: 360, to: 1000, len: 0.3, gain: 0.07 }], act: "jump", who: 3 },
  ],
};
