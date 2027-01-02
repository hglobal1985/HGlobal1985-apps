import { type Scenic, tile } from "../scenic/spec.ts";
import { wrap } from "../wrap.ts";

const BLADES = ["#F4717F", "#FFD452", "#5FB4EC", "#7CCB86"];
const mill = wrap(26, 26, `<g transform="translate(13 13) scale(.37)">${BLADES.map((c, i) => `<g transform="rotate(${i * 90 + 12})"><path d="M0 0L0-34C12-34 26-27 30-14C20-18 8-12 0 0Z" fill="${c}"/><path d="M0 0L0-34C6-26 8-14 0 0Z" fill="#fff" opacity=".45"/></g>`).join("")}<circle r="6" fill="#fff" stroke="#E59B2E" stroke-width="2.500"/></g>`);
const balloon = (a: string, b: string): string => wrap(26, 40, `<path d="M13 27Q17 32 13 36T13 40" stroke="${b}" stroke-width="1" fill="none" opacity=".7"/><path d="M13 27C4 21 1 16 1 11A12 11.500 0 0 1 25 11C25 16 22 21 13 27Z" fill="${a}"/><path d="M13 27C22 21 25 16 25 11A12 11.500 0 0 0 18 .6C22 9 21 19 13 27Z" fill="${b}" opacity=".5"/><path d="M10.500 29L13 26L15.500 29Z" fill="${b}"/><path d="M5.500 10Q5.500 4.500 11 3" stroke="#fff" stroke-width="2.200" stroke-linecap="round" fill="none" opacity=".8"/>`);
const bubble = wrap(24, 24, '<circle cx="12" cy="12" r="10.500" fill="#BFE6FA" opacity=".4" stroke="#8CCBF3" stroke-width="1.400"/><path d="M5.500 11Q6 6 11 5" stroke="#fff" stroke-width="2.200" stroke-linecap="round" fill="none"/><circle cx="16.500" cy="16.500" r="1.600" fill="#F9B6CF"/>');
const RED = balloon("#F4717F", "#CF4358"), BLUE = balloon("#5FB4EC", "#2F86C8"), YELLOW = balloon("#FFD452", "#E8A62A");
const BEAR = wrap(28, 28, '<circle cx="6" cy="7" r="4.800" fill="#BC7740"/><circle cx="22" cy="7" r="4.800" fill="#BC7740"/><circle cx="6" cy="7" r="2.400" fill="#F3BE96"/><circle cx="22" cy="7" r="2.400" fill="#F3BE96"/><path d="M14 3.500C21.500 3.500 26 9 26 15C26 22 21 26 14 26S2 22 2 15C2 9 6.500 3.500 14 3.500Z" fill="#D18D52"/><ellipse cx="14" cy="19" rx="5.800" ry="4.300" fill="#FCE6C8"/><path d="M12 17Q14 16 16 17Q15.500 19 14 19T12 17Z" fill="#3B2526"/><path d="M12 20.500Q14 22.500 16 20.500" stroke="#6B3E40" stroke-width="1.100" fill="none" stroke-linecap="round"/><circle cx="9" cy="14" r="1.700" fill="#3B2526"/><circle cx="19" cy="14" r="1.700" fill="#3B2526"/><circle cx="6.500" cy="18" r="1.900" fill="#FF9FAE" opacity=".8"/><circle cx="21.500" cy="18" r="1.900" fill="#FF9FAE" opacity=".8"/>');
const TRAIN = wrap(34, 30, '<path d="M3 6H14V12H3Z" fill="#FFD452"/><path d="M5 11H13V22H5Z" fill="#F4717F"/><rect x="7" y="13" width="5" height="5" rx="1" fill="#DDF3FF"/><path d="M13 14H27C30 14 31 16 31 18V22H13Z" fill="#5FB4EC"/><path d="M23 14V9H21.500V7H28.500V9H27V14Z" fill="#2F86C8"/><path d="M2 6.500Q8.500 3 15 6.500" stroke="#E8A62A" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M3 22H32V24H3Z" fill="#2F6FA8"/><circle cx="9" cy="25" r="4" fill="#FFD452" stroke="#E8A62A" stroke-width="1.500"/><circle cx="19" cy="25" r="4" fill="#FFD452" stroke="#E8A62A" stroke-width="1.500"/><circle cx="28" cy="25.500" r="3.400" fill="#FFD452" stroke="#E8A62A" stroke-width="1.500"/><circle cx="26" cy="3.500" r="2.400" fill="#fff" stroke="#BBD8EC" stroke-width=".8"/>');
const TOWER = wrap(34, 34, '<path d="M17 3L3 14H31Z" fill="#F4717F"/><path d="M17 3L12 14H22Z" fill="#FFF8E4"/><path d="M3 14h7c0 5-7 5-7 0ZM24 14h7c0 5-7 5-7 0Z" fill="#FFD452"/><path d="M10 14h7c0 5-7 5-7 0ZM17 14h7c0 5-7 5-7 0Z" fill="#5FB4EC"/><path d="M6 18V29M28 18V29M17 18V29" stroke="#E8A62A" stroke-width="2"/><circle cx="11.500" cy="23" r="3.400" fill="#FFF8E4" stroke="#DE6F82" stroke-width="1.600"/><circle cx="22.500" cy="23" r="3.400" fill="#FFF8E4" stroke="#2F86C8" stroke-width="1.600"/><path d="M2 29H32L33 33H1Z" fill="#F4717F"/>');
const FLAGS = ["#F4717F", "#FFD452", "#7CCB86", "#5FB4EC", "#A58BE0", "#FFA552"], PALE = ["#FFC3CA", "#FFE79A", "#BFEAC4", "#FFFFFF", "#D9CCF7", "#FFD3A6"];
const flags = (w: number, n: number, colors: readonly string[], h: number, dip: number): string => Array.from({ length: n }, (_, i) => { const u = w / n, x = i * u, y = 1.500 + Math.sin(((i + 0.5) / n) * Math.PI) * dip; return `<path d="M${(x + 1).toFixed(1)} ${y.toFixed(1)}h${(u - 2).toFixed(1)}c0 ${h} ${(-(u - 2)).toFixed(1)} ${h} ${(-(u - 2)).toFixed(1)} 0z" fill="${colors[i % colors.length]}"/>`; }).join("");

/** 四月「兒童節快樂」：彩虹下的小樂園，小熊、小兔子、小貓。風景在 scene.mjs。 */
export const SPEC: Scenic = {
  id: "kids",
  title: "兒童節快樂",
  v: 1,
  ink: "#FFFFFF",
  shade: "0 2px 8px rgba(16,70,130,.75),0 0 3px rgba(16,70,130,.7)",
  ground: "#6DBD68",
  tag: ["rgba(20,84,154,.84)", "#FFFFFF"],
  bits: [RED, mill, bubble, YELLOW, BLUE],
  air: { way: "rise", n: 10, size: [11, 19], day: 0.6, night: 0.5, use: [0, 2, 1, 2, 3, 4], secs: 18 },
  lace: tile(84, 13, `<path d="M0 1.500Q42 7.500 84 1.500" stroke="#BFE0F7" stroke-width="1" fill="none"/>${flags(84, 6, PALE, 11, 3)}`),
  hang: tile(96, 20, `<path d="M0 1Q48 11 96 1" stroke="#C98F54" stroke-width="1.200" fill="none"/>${flags(96, 6, FLAGS, 16, 5)}`),
  pin: mill,
  walker: TRAIN,
  goal: TOWER,
  bar: "#FFB23E",
  badge: BEAR,
  chat: { light: ["#D9F0FC", "#FFF9E8"], dark: ["#0E1C30", "#173250"] },
  deep: "linear-gradient(#0D3A72,#1A5FAE 60%,#4D9BDC)",
  actors: [
    { name: "wheel", box: [2, 70, 76, 76], move: "vspin", secs: 40 },
    { name: "bunch", box: [182, 46, 58, 72], move: "vsway", secs: 5 },
    { name: "hot", box: [314, 8, 38, 54], move: "vbob", secs: 6 },
  ],
  toys: [
    { label: "按摩天輪，會飄出泡泡", box: [2, 68, 78, 96], sound: [{ from: 523, len: 0.3, gain: 0.05 }, { from: 659, at: 0.16, len: 0.3, gain: 0.05 }, { from: 784, at: 0.32, len: 0.3, gain: 0.05 }, { from: 1047, at: 0.48, len: 0.6, gain: 0.05 }], act: "burst" },
    { label: "按小熊，氣球會跳起來", box: [150, 46, 74, 140], sound: [{ from: 320, to: 900, len: 0.28, gain: 0.07 }, { from: 420, to: 1100, at: 0.24, len: 0.28, gain: 0.06 }], act: "jump", who: 1 },
    { label: "按旋轉木馬，會響起音樂盒", box: [254, 70, 104, 104], sound: [{ from: 1319, len: 0.4, gain: 0.05 }, { from: 1047, at: 0.22, len: 0.4, gain: 0.05 }, { from: 1175, at: 0.44, len: 0.4, gain: 0.05 }, { from: 1568, at: 0.66, len: 0.9, gain: 0.05 }], act: "rain" },
  ],
};
