import { type Scenic, tile } from "../scenic/spec.ts";
import { wrap } from "../wrap.ts";

const drop = (c: string): string => wrap(24, 24, `<path d="M12 2C16 9 19 12 19 16A7 7 0 0 1 5 16C5 12 8 9 12 2Z" fill="${c}"/><path d="M8.500 15A4 4 0 0 0 12 19.500" stroke="#fff" stroke-width="1.700" fill="none" stroke-linecap="round" opacity=".9"/>`);
const petal = wrap(24, 24, '<g transform="translate(12 12) rotate(28)"><path d="M0 10C-7 5-7-4 0-11C7-4 7 5 0 10Z" fill="#F9B3C8"/><path d="M0-11C5-4 5 3 0 10C2 3 2-4 0-11Z" fill="#EE7F9F" opacity=".7"/></g>');
const LOTUS_BODY = '<path d="M14 23C6 22 2 17 1 12C5 11 9 13 11 15C9 10 9 6 10 3C12 4 13 5 14 7C15 5 16 4 18 3C19 6 19 10 17 15C19 13 23 11 27 12C26 17 22 22 14 23Z" fill="#F9B3C8"/><path d="M14 23C9 19 9 11 14 5C19 11 19 19 14 23Z" fill="#FFE3EB"/><path d="M14 23C10 21 7 18 6 14M14 23C18 21 21 18 22 14" stroke="#EE7F9F" stroke-width="1.100" fill="none" stroke-linecap="round"/>';
const LOTUS = wrap(28, 26, LOTUS_BODY);
const ZONG_BODY = '<path d="M14 2C17 2 18 4 20 7L27 19C29 23 27 26 23 26H5C1 26-1 23 1 19L8 7C10 4 11 2 14 2Z" fill="#FFF8E6"/><path d="M0 17C5 18 10 21 14 26H5C1 26-1 22 0 17ZM28 17C23 18 17 21 12 26H23C27 26 29 22 28 17Z" fill="#6BAE56"/><path d="M28 17C22 18 16 21 12 26" stroke="#3E7F3C" stroke-width=".9" fill="none"/><path d="M1 21Q14 26 27 21" stroke="#D8A860" stroke-width="1.700" fill="none"/><path d="M9.500 13q1.300-1.800 2.600 0M16 13q1.300-1.800 2.600 0" stroke="#5a3b2e" stroke-width="1.300" fill="none" stroke-linecap="round"/><path d="M12.500 15.500q1.500 2 3 0" stroke="#5a3b2e" stroke-width="1.200" fill="none" stroke-linecap="round"/><circle cx="8.500" cy="15.500" r="1.400" fill="#FF9E9A"/><circle cx="19.500" cy="15.500" r="1.400" fill="#FF9E9A"/>';
const ZONG = wrap(28, 28, ZONG_BODY);
const LEAF = wrap(26, 24, '<path d="M13 12L21 3C26 7 26 16 20 20C14 24 5 22 2 16C-1 9 4 2 11 2C15 2 17 2 18 3Z" fill="#6DBB76"/><path d="M13 12L4 8M13 12L4 17M13 12L12 21M13 12L21 15M13 12L11 3" stroke="#CDEFC0" stroke-width="1" stroke-linecap="round"/>');
const BOAT = wrap(36, 30, '<path d="M1 14C5 20 9 21 15 21H25C28 21 30 18 30 14L34 24C32 28 29 28 26 28H11C5 28 2 22 1 14Z" fill="#DD2F24"/><path d="M5 20C9 22 20 22 30 20" stroke="#FFCB4a" stroke-width="1.600" fill="none"/><path d="M26 18C25 12 25 7 29 5C33 4 35 7 34 10L30 12C31 14 31 17 30 19Z" fill="#DD2F24"/><path d="M26 8L22 4M27 6L25 1" stroke="#F0A11F" stroke-width="1.800" stroke-linecap="round"/><circle cx="30.500" cy="8" r="1.100" fill="#fff"/><path d="M1 14C0 9 2 6 5 5C4 9 6 11 7 15Z" fill="#17948F"/><circle cx="12" cy="12" r="2.800" fill="#F7C79C"/><path d="M8.500 20C8.500 16 10 15 12 15S15.500 16 15.500 20Z" fill="#1E6FC4"/><circle cx="20" cy="12" r="2.800" fill="#F7C79C"/><path d="M16.500 20C16.500 16 18 15 20 15S23.500 16 23.500 20Z" fill="#1E6FC4"/><path d="M9 10.500a3 3 0 0 1 6 0ZM17 10.500a3 3 0 0 1 6 0Z" fill="#FFD34d"/>');
const FLAG = wrap(30, 34, '<path d="M7 33V3" stroke="#7a4a22" stroke-width="2.200" stroke-linecap="round"/><circle cx="7" cy="3" r="2.400" fill="#FFD65a"/><path d="M8 5C14 1 19 9 28 4L23 12L28 20C19 24 14 15 8 19Z" fill="#E8402E"/><path d="M11 8C15 6 19 11 23 8.500M11 16C15 14 19 19 23 16.500" stroke="#FFD65a" stroke-width="1.400" fill="none"/>');
const tri = (x: number, c: string): string => `<path d="M${x} ${4 + 3 * Math.sin((x / 48) * Math.PI)}h11l-5.500 11z" fill="${c}"/>`;
const wave = (y: number, o: number): string => `<path d="M0 ${y}q10-8 20 0t20 0" stroke="#fff" stroke-width="1.600" fill="none" opacity="${o}"/>`;

/** 六月「龍舟端午」：淡江大橋下的龍舟競渡。風景在 scene.mjs。 */
export const SPEC: Scenic = {
  id: "dragonboat",
  title: "龍舟端午",
  v: 1,
  ink: "#FFFFFF",
  shade: "0 2px 8px rgba(5,50,95,.75),0 0 3px rgba(5,50,95,.7)",
  ground: "#0E7FA8",
  tag: ["rgba(8,60,100,.8)", "#FFFFFF"],
  bits: [LOTUS, drop("#8ED6F0"), LEAF, petal],
  air: { way: "glow", n: 11, size: [9, 17], day: 0.7, night: 0.55, use: [1, 3, 1, 1, 3] },
  lace: tile(40, 15, `${wave(8, 0.42)}${wave(13, 0.2)}`),
  hang: tile(48, 20, `<path d="M0 4Q12 9 24 4T48 4" stroke="#7a4a22" stroke-width="1.400" fill="none"/>${tri(1, "#E8503A")}${tri(13, "#FFC93a")}${tri(25, "#2F8FD0")}${tri(37, "#3FA76a")}`),
  pin: ZONG,
  walker: BOAT,
  goal: FLAG,
  bar: "#E8503A",
  badge: ZONG,
  chat: { light: ["#CDE9F5", "#ECF8F6"], dark: ["#0B1A24", "#0F2F3B"] },
  deep: "linear-gradient(#06324C,#0C587E 60%,#1C86A8)",
  actors: [
    { name: "team", box: [12, 52, 306, 142], move: "vbob", secs: 3.2 },
    { name: "baby", box: [282, 126, 76, 66], move: "vbob", secs: 4, late: -1.6 },
  ],
  toys: [
    { label: "按龍舟，鼓手會打鼓", box: [30, 92, 200, 96], sound: [{ from: 150, to: 70, len: 0.2, gain: 0.16 }, { from: 150, to: 70, at: 0.26, len: 0.2, gain: 0.16 }, { from: 180, to: 80, at: 0.52, len: 0.14, gain: 0.16 }, { from: 180, to: 80, at: 0.66, len: 0.14, gain: 0.16 }, { from: 150, to: 60, at: 0.82, len: 0.3, gain: 0.18 }], act: "jump", who: 0 },
    { label: "按龍頭，水花會濺起來", box: [232, 84, 84, 100], sound: [{ from: 420, to: 180, len: 0.24, type: "triangle", gain: 0.07 }, { from: 900, to: 300, at: 0.1, len: 0.3, gain: 0.05 }], act: "burst" },
    { label: "按小粽子，會跳一下", box: [300, 124, 58, 64], sound: [{ from: 523, to: 784, len: 0.14, type: "triangle", gain: 0.06 }, { from: 659, to: 1047, at: 0.16, len: 0.18, type: "triangle", gain: 0.06 }], act: "jump", who: 1 },
  ],
};
