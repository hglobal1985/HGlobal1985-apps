import { type Scenic, tile } from "../scenic/spec.ts";
import { wrap } from "../wrap.ts";

const FOUR = [0, 90, 180, 270];
const osmanthus = (a: string, b: string): string => wrap(24, 24, `<g transform="translate(12 12)">${FOUR.map((r) => `<path d="M0 0C-5-3-5-10 0-11C5-10 5-3 0 0Z" fill="${a}" transform="rotate(${r})"/>`).join("")}<circle r="2.300" fill="${b}"/></g>`);
const MOON = wrap(30, 30, '<circle cx="15" cy="15" r="14" fill="#FFF0BE"/><circle cx="15" cy="15" r="14" fill="none" stroke="#E9C27A" stroke-width="1.400"/><path d="M8 22C6 18 9 14 13 14C15 14 16 13 16.500 11.500C14.500 9 13 5.500 13.500 3.800C16 4 18 7 19 9C19 6 20 3.500 21.700 2.800C23.300 5 23 9 22 10.700C25 12 26 15 24.500 16.600C23.300 17.800 21.700 17.600 21.300 18.800C21.700 21 21.300 23 20.400 24H10C9 23.500 8.300 23 8 22Z" fill="#B58BD6"/><circle cx="22" cy="14" r="1" fill="#3A2044"/>');
const CAKE = wrap(28, 28, '<path d="M14 1.500C16 1.500 17 3.500 19 3.800C21 4 23 3.800 24 5.500C25 7 24.300 9 25 11C25.500 12.500 27 13.500 26.800 15.500C26.500 17.500 24.500 18 23.800 20C23 22 23 24 21 24.800C19 25.500 17.500 24.300 15.500 24.800C14 25.300 13 26.700 11 26.300C9 25.800 8.700 23.800 7 22.700C5.300 21.600 3.300 21.600 2.600 19.700C2 18 3.300 16.300 3 14.300C2.800 12.500 1.500 11 2.200 9.200C3 7.300 5 7.300 6.500 6C8 4.700 8.300 2.800 10.200 2C11.700 1.400 12.600 1.500 14 1.500Z" fill="#DA8A38"/><circle cx="14" cy="14" r="8.800" fill="#F2B15C"/><path d="M14 7.500C15.800 9.500 15.800 11.500 14 13C12.200 11.500 12.200 9.500 14 7.500ZM14 20.500C12.200 18.500 12.200 16.500 14 15C15.800 16.500 15.800 18.500 14 20.500ZM7.500 14C9.500 12.200 11.500 12.200 13 14C11.500 15.800 9.500 15.800 7.500 14ZM20.500 14C18.500 15.800 16.500 15.800 15 14C16.500 12.200 18.500 12.200 20.500 14Z" fill="#B5662A"/>');
const dot = wrap(24, 24, '<circle cx="12" cy="12" r="11" fill="#FFE9B0" opacity=".25"/><circle cx="12" cy="12" r="6" fill="#FFDF94" opacity=".55"/><circle cx="12" cy="12" r="3" fill="#FFF8DC"/>');
const LAMP = wrap(26, 34, '<path d="M13 0V5" stroke="#C4933F" stroke-width="1.600"/><path d="M8 5H18V8H8Z" fill="#C4933F"/><path d="M7 8H19C25 12 25 21 19 24H7C1 21 1 12 7 8Z" fill="#E4573F" stroke="#E9C27A" stroke-width="1.200"/><path d="M13 8V24M9 8C6.500 13 6.500 19 9 24M17 8C19.500 13 19.500 19 17 24" stroke="#FFD98A" stroke-width="1" fill="none"/><path d="M8 24H18V27H8Z" fill="#C4933F"/><path d="M13 27V33" stroke="#E4573F" stroke-width="2.600" stroke-linecap="round"/>');
const RABBIT = wrap(32, 32, '<path d="M4 26C1 21 5 13 13 13C16 13 17.500 12 18 10C16 6 13 2 14 0.500C17 .5 20 5 21.500 8C21.500 4 22.500 1 25 .5C27 3 26.500 8 25.500 10C29 11.500 30.500 15 28.500 17C27 18.500 24.500 18.500 24 20C24.500 23 24 26 22.500 28H6.500Z" fill="#FFF8EE" stroke="#C9A8DC" stroke-width="1"/><path d="M15.500 2.500C17.500 4 19.500 7 20.500 9M24.500 3C25 5.500 24.500 8 24 9.500" stroke="#F6A9B4" stroke-width="1.300" fill="none" stroke-linecap="round"/><circle cx="26" cy="13.500" r="1.200" fill="#4A2540"/><circle cx="3.800" cy="23.500" r="3" fill="#fff" stroke="#C9A8DC" stroke-width=".8"/>');
const TOWER = wrap(34, 36, '<path d="M5 34H29V29H5Z" fill="#D9C6E8"/><path d="M8 20H26V29H8Z" fill="#B93B4C"/><path d="M11 22h3v5h-3zM15.500 22h3v5h-3zM20 22h3v5h-3z" fill="#FFD98A"/><path d="M2 21C7 20 9 17 10 14H24C25 17 27 20 32 21Z" fill="#3A4AA0"/><path d="M11 8H23V14H11Z" fill="#B93B4C"/><path d="M14 9.500h2.400v3.500H14zM17.600 9.500H20v3.500h-2.400z" fill="#FFD98A"/><path d="M6 9C10 8 12 5.500 13 3H21C22 5.500 24 8 28 9Z" fill="#4C5FB5"/><path d="M17 0V3M2 21H32M6 9H28" stroke="#EBBE67" stroke-width="1.400" stroke-linecap="round"/>');
const swirl = (x: number, c: string, o: number, y = 1): string => `<path d="M${x} ${y}c0 9 9 10 11 5c1-3-3-4-4-1M${x + 12} ${y + 5}h12M${x + 36} ${y}c0 9-9 10-11 5c-1-3 3-4 4-1" fill="none" stroke="${c}" stroke-width="1.400" stroke-linecap="round" opacity="${o}"/>`;

/** 九月「月圓中秋」：嫦娥奔月，下面是雲海和賞月的玉兔。風景在 scene.mjs。 */
export const SPEC: Scenic = {
  id: "moon",
  title: "月圓中秋",
  v: 1,
  ink: "#FFE9B4",
  shade: "0 2px 8px rgba(18,11,58,.9),0 0 3px rgba(18,11,58,.8)",
  ground: "#2C1C62",
  tag: ["rgba(25,15,75,.82)", "#FFE9B4"],
  bits: [osmanthus("#FFC55E", "#C97A2A"), dot, CAKE, osmanthus("#FFE09A", "#D9923A")],
  air: { way: "fall", n: 10, size: [10, 16], day: 0.72, night: 0.65, use: [0, 3, 1, 0, 3], secs: 18 },
  lace: tile(44, 13, swirl(4, "#F0C668", 0.7)),
  hang: tile(80, 20, `<path d="M0 1H80" stroke="#C4933F" stroke-width="2"/>${swirl(2, "#9B7BC6", 1, 2)}<path d="M60 1V5" stroke="#B47A2C" stroke-width="1.300"/><path d="M55 5H65C70 8 70 14 65 16H55C50 14 50 8 55 5Z" fill="#E4573F" stroke="#C4933F"/><path d="M60 5V16M57 5.500C55.500 9 55.500 12 57 15.500M63 5.500C64.500 9 64.500 12 63 15.500" stroke="#FFD98A" stroke-width=".8" fill="none"/><path d="M60 16V19.500" stroke="#E4573F" stroke-width="2"/>`),
  pin: MOON,
  walker: RABBIT,
  goal: TOWER,
  bar: "#D9779B",
  badge: LAMP,
  chat: { light: ["#E7DEF7", "#FCF1E6"], dark: ["#130C33", "#291A55"] },
  deep: "linear-gradient(#1A0F45,#2E1D70 60%,#5B3E9C)",
  actors: [
    { name: "lamp", box: [104, -2, 40, 56], move: "vhang", secs: 5 },
    { name: "lady", box: [106, 22, 152, 150], move: "vbob", secs: 5 },
    { name: "front", box: [50, 130, 260, 64], move: "vdrift", secs: 20 },
  ],
  toys: [
    { label: "按嫦娥，桂花會飄下來", box: [124, 26, 130, 112], sound: [{ from: 880, len: 0.7, gain: 0.05 }, { from: 1047, at: 0.16, len: 0.7, gain: 0.05 }, { from: 1319, at: 0.32, len: 0.7, gain: 0.05 }, { from: 1760, at: 0.48, len: 1.2, gain: 0.045 }], act: "rain" },
    { label: "按玉兔，會跳一下", box: [150, 138, 92, 54], sound: [{ from: 523, to: 880, len: 0.14, gain: 0.07 }, { from: 659, to: 1175, at: 0.2, len: 0.16, gain: 0.06 }], act: "jump", who: 2 },
    { label: "按樓閣，鐘會響", box: [262, 70, 96, 96], sound: [{ from: 262, len: 1.8, gain: 0.1 }, { from: 393, len: 1.4, gain: 0.04 }, { from: 655, len: 1, gain: 0.025 }], act: "burst" },
  ],
};
