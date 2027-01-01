/**
 * 「賀新年」怎麼擺：亮著燈的年街、三隻小羊一起舉的金龍、舞獅、大鼓、燈籠、鞭炮（零件在 pieces.ts）。App、短影音、LINE 引導頁、登入頁共用。
 * 首頁那張在 App 裡是一塊一塊會動的，伺服器先畫的是同一個位置、不會動的整張（COVER），換手時才不會跳。
 */
import { CAPE, CHUN, CRACKER, DRAGON, DRUM, FACE, FU, JI, LAMB, LANTERN, LINK, LION, type Piece, TAIL, TRUNK, XI, YANG } from "./pieces.ts";

const n = (v: number): number => Math.round(v * 10) / 10;
export const SKY = "linear-gradient(#2A071E, #6A1222 42%, #B3352A 74%, #F08A3E)";

/** 一塊圖放在哪裡：s＝放大幾倍、flip＝左右相反、turn＝轉幾度。 */
export type Spot = readonly [piece: Piece, x: number, y: number, s: number, flip?: boolean, turn?: number];
export const put = ([p, x, y, s, flip, turn]: Spot): string => `<g transform="translate(${n(x)} ${n(y)})${turn ? `rotate(${turn})` : ""}scale(${flip ? -s : s} ${s})">${p[5]}</g>`;
/** 用到的漸層，一種只寫一次。 */
export const defs = (...list: readonly Piece[]): string => `<defs>${[...new Set(list.map((p) => p[4]))].join("")}</defs>`;
/** 擺好的一整組。第二個：在第幾塊前面再插一段。同一塊用到兩次以上就只寫一次圖，其他的用指的，檔案才小。 */
export const all = (list: readonly Spot[], [at, more]: readonly [number, string] = [0, ""]): string => {
  const pieces = list.map((x) => x[0]);
  const many = [...new Set(pieces)].filter((p) => pieces.filter((q) => q === p).length > 1);
  const name = (p: Piece): string => `cu${/id="(c[0-9a-z]+?)0?"/.exec(p[4])?.[1] ?? p[5].length}`;
  return `${defs(...pieces)}<defs>${many.map((p) => `<g id="${name(p)}">${p[5]}</g>`).join("")}</defs>${list.map((x, i) => (i === at ? more : "") + (many.includes(x[0]) ? put(x).replace(x[0][5], `<use href="#${name(x[0])}"/>`) : put(x))).join("")}`;
};
/** 單獨一塊，撐滿放它的那一格。 */
export const alone = (...list: readonly Spot[]): string => {
  const [p, x, y, s, flip] = list[0]!;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(x + (flip ? -(p[0] + p[2]) : p[0]) * s)} ${n(y + p[1] * s)} ${n(p[2] * s)} ${n(p[3] * s)}" width="100%" height="100%" style="display:block">${all(list)}</svg>`;
};

/** 同一顆獅頭換顏色：金獅、綠獅（漸層的名字也要換，才不會和紅的混在一起）。 */
const tint = (p: Piece, name: string, [a, b, c]: readonly [string, string, string]): Piece => {
  const id = /id="(c[0-9a-z])/.exec(p[4])![1]!;
  const dip = (s: string): string => s.replaceAll(`"${id}`, `"${name}`).replaceAll(`#${id}`, `#${name}`).replaceAll("#FF8A5A", a).replaceAll("#E3262A", b).replaceAll("#A00F1C", c);
  return [p[0], p[1], p[2], p[3], dip(p[4]), dip(p[5])];
};
export const LION_GOLD = tint(LION, "cg", ["#FFE98A", "#F9B528", "#D67A12"]);
export const LION_GREEN = tint(LION, "cn", ["#8FEBC0", "#1FA576", "#0E6B4C"]);
/** 一整隻舞獅，朝左。 */
export const lion = (x: number, y: number, s: number, flip = false): Spot[] => [[TRUNK, x, y, s, flip], [LION, x + (flip ? 4 : -4) * s, y - 12 * s, s, flip]];
/** 小羊披著獅子皮，朝右。 */
export const lambLion = (x: number, y: number, s: number, head: Piece = LION_GOLD, flip = false): Spot[] => {
  const d = flip ? -s : s;
  return [[LAMB, x, y, s, flip], [CAPE, x, y, s, flip], [head, x + 38 * d, y - 36 * s, s * 0.62, flip], [FACE, x + 40 * d, y - 4 * s, s * 0.9, flip]];
};

/** 一排小羊（朝右），後面再接別的。at＝[左, 上, 大小]。 */
export const sheepRow = (at: readonly (readonly [number, number, number])[], more: readonly Spot[] = []): string => all([...at.map(([x, y, s]): Spot => [LAMB, x, y, s]), ...more]);

/** 龍身體一節一節往後排，一節比一節晚一點點往上（看起來像波浪）。h＝波浪多高。 */
export const WAVE = { secs: 2.6, step: 0.19 } as const;
export const waveAt = (i: number): number => -Math.cos((i * WAVE.step * 2 * Math.PI) / WAVE.secs);
const GAP = 25;
/** 第幾節的粗細：脖子細一點、中間粗、後面慢慢變細。 */
const thick = (i: number, all_: number): number => (i === 0 ? 0.92 : 1 - Math.max(0, i / all_ - 0.45) * 1.05);
/** 一條龍：脖子在 (x, y)，朝左。回傳從尾巴到頭（後面的先畫）。 */
export const dragon = (x: number, y: number, s: number, links: number): { spot: Spot; i: number }[] => {
  const body = Array.from({ length: links }, (_, i) => ({ spot: [LINK, x + i * GAP * s, y, s * thick(i, links)] as Spot, i }));
  return [{ spot: [TAIL, x + links * GAP * s - 2 * s, y, s * thick(links, links) * 1.15] as Spot, i: links }, ...body.reverse(), { spot: [DRAGON, x + 2 * s, y - 2 * s, s * 0.62] as Spot, i: 0 }];
};

const WIN = "#FFD27A";
/** 一間兩層樓的店：腳底中間在 (x, y)。分四層回傳：牆、亮著的窗、窗格、屋頂，同一排的疊在一起畫，檔案才小。 */
const shop = (x: number, y: number, w: number, h: number): [string, string, string, string] => {
  const roof = (top: number, k: number, d: number): string => {
    const [a, b] = [w * 0.58 * k, h * d];
    return `M${n(x - a)} ${n(top - b * 0.1)}Q${n(x - a * 0.72)} ${n(top + b * 0.05)} ${n(x - a * 0.52)} ${n(top - b)}H${n(x + a * 0.52)}Q${n(x + a * 0.72)} ${n(top + b * 0.05)} ${n(x + a)} ${n(top - b * 0.1)}Q${n(x + a * 0.8)} ${n(top + b * 0.3)} ${n(x + a * 0.66)} ${n(top + b * 0.2)}H${n(x - a * 0.66)}Q${n(x - a * 0.8)} ${n(top + b * 0.3)} ${n(x - a)} ${n(top - b * 0.1)}z`;
  };
  let [glass, bars] = ["", ""];
  for (const [low, tall] of [[0.06, 0.28], [0.52, 0.2]] as const)
    for (const k of [-0.27, 0, 0.27]) {
      const [l, t, ww, hh] = [x + w * (k - 0.1), y - h * (low + tall), w * 0.2, h * tall];
      glass += `M${n(l)} ${n(t)}h${n(ww)}v${n(hh)}h${n(-ww)}z`;
      bars += `M${n(l + ww / 3)} ${n(t)}v${n(hh)}M${n(l + (ww * 2) / 3)} ${n(t)}v${n(hh)}M${n(l)} ${n(t + hh * 0.42)}h${n(ww)}`;
    }
  return [`M${n(x - w * 0.43)} ${n(y)}v${n(-h * 0.8)}h${n(w * 0.86)}v${n(h * 0.8)}z`, glass, bars, roof(y - h * 0.4, 0.94, 0.11) + roof(y - h * 0.78, 1, 0.22)];
};
/** 一整排店。list＝[中心, 寬, 高]。 */
const row = (y: number, list: readonly (readonly [number, number, number])[], wall: string, tile: string, line = 1): string => {
  const parts = list.map(([x, w, h]) => shop(x, y, w, h));
  const of = (i: 0 | 1 | 2 | 3): string => parts.map((p) => p[i]).join("");
  return `<path d="${of(0)}" fill="${wall}"/><path d="${of(1)}" fill="${WIN}"/><path d="${of(2)}" stroke="#6A1A14" stroke-width="${line}"/><path d="${of(3)}" fill="${tile}" stroke="#E8B54A" stroke-width="${line}"/>`;
};
/** 街底的牌樓。 */
const arch = (x: number, y: number, h: number): string =>
  `<path d="${[-0.62, -0.24, 0.24, 0.62].map((k) => `M${n(x + k * h - h * 0.045)} ${n(y)}v${n(-h * 0.72)}h${n(h * 0.09)}v${n(h * 0.72)}z`).join("")}" fill="#A61A1E"/><path d="M${n(x - h * 0.7)} ${n(y - h * 0.72)}h${n(h * 1.4)}v${n(h * 0.12)}h${n(-h * 1.4)}z" fill="#1E5B57"/><path d="${[[0.62, 0.98, 0.2], [0.84, 0.56, 0.2]].map(([t, a, b]) => `M${n(x - a! * h)} ${n(y - t! * h - h * 0.12)}Q${n(x - a! * h * 0.7)} ${n(y - t! * h - h * 0.06)} ${n(x - a! * h * 0.55)} ${n(y - t! * h - h * b!)}h${n(a! * h * 1.1)}Q${n(x + a! * h * 0.7)} ${n(y - t! * h - h * 0.06)} ${n(x + a! * h)} ${n(y - t! * h - h * 0.12)}L${n(x + a! * h * 0.8)} ${n(y - t! * h)}H${n(x - a! * h * 0.8)}z`).join("")}" fill="#E2A53A" stroke="#FFE0A0" stroke-width=".8"/>`;
/** 地上的石板：愈遠愈密。 */
const floor = (from: number, to: number, y: number, low: number, mid: number): string => {
  const h = low - y;
  const across = Array.from({ length: 8 }, (_, i) => `M${from} ${n(y + h * ((i + 1) / 9) ** 1.8)}H${to}`).join("");
  const along = Array.from({ length: 19 }, (_, i) => `M${n(mid + (i - 9) * 12)} ${y}L${n(mid + (i - 9) * 120)} ${low}`).join("");
  return `<linearGradient id="cfl" x2="0" y2="1"><stop stop-color="#D9652F"/><stop offset=".55" stop-color="#7A1D20"/><stop offset="1" stop-color="#3A0B14"/></linearGradient><path d="M${from} ${y}H${to}V${low}H${from}z" fill="url(#cfl)"/><path d="${across}${along}" stroke="#2A0610" stroke-opacity=".22"/>`;
};
const glow = (x: number, y: number, r: number): string => `<radialGradient id="cgl"><stop stop-color="#FFD58A" stop-opacity=".95"/><stop offset=".5" stop-color="#FF9A4A" stop-opacity=".35"/><stop offset="1" stop-color="#FF8A3C" stop-opacity="0"/></radialGradient><circle cx="${x}" cy="${y}" r="${r}" fill="url(#cgl)"/>`;
/** 整條年街：y＝地平線、low＝最下面、k＝放大幾倍（手機看得到的是中間 390）。 */
export const street = (from: number, to: number, y: number, low: number, k = 1): string => {
  const mid = 195;
  const both = (list: readonly (readonly [number, number, number])[]): [number, number, number][] => list.flatMap(([x, w, h]): [number, number, number][] => [[mid - x * k, w * k, h * k], [mid + x * k, w * k, h * k]]).filter(([x, w]) => x + w > from && x - w < to);
  return `${glow(mid, y, 190 * k)}${arch(mid, y, 40 * k)}${row(y, both([[62, 44, 40], [98, 46, 48]]), "#8A2A22", "#2C4A4E", 0.6 * k)}${row(y + 5 * k, both([[142, 64, 72], [206, 78, 84]]), "#7A211E", "#244347", 0.8 * k)}${row(y + 12 * k, both([[284, 96, 106], [378, 104, 98], [480, 108, 112], [586, 106, 100]]), "#6A1A1C", "#1C393D", k)}${floor(from, to, y + 11 * k, low, mid)}`;
};

const LETTER = [CHUN, FU, YANG, JI, XI] as const;
/** 一盞燈籠，上面有字。 */
export const lamp = (x: number, y: number, s: number, i: number): Spot[] => [[LANTERN, x, y, s], [LETTER[i % LETTER.length]!, x, y, s]];
/** 掛燈籠的繩子。 */
const rope = (from: number, to: number, y: number, dip: number): string => `<path d="M${from} ${y}Q${n((from + to) / 2)} ${y + dip * 2} ${to} ${y}" fill="none" stroke="#5A1A14" stroke-width="1.2"/>`;

/** 一場熱鬧怎麼擺（以手機看得到的中間 390 為準）。lamps、strings＝[x, y, 大小]；wave＝一起一伏多高。 */
export type Troupe = {
  lamps: readonly (readonly [number, number, number])[];
  strings: readonly (readonly [number, number, number])[];
  dragon: { x: number; y: number; s: number; n: number };
  /** 三隻小羊各在龍的第幾節下面、站多低、多大。 */
  lambs: readonly number[];
  lamb: { y: number; s: number };
  wave: number;
  lion: { x: number; y: number; s: number };
  drum: { x: number; y: number; s: number };
};
export const lambX = (t: Troupe, i: number): number => t.dragon.x + (i * GAP + 4) * t.dragon.s;
export const POLE = "#C98A3A";
/** 不會動的一整組：伺服器先畫的、登入頁、圖檔用。 */
export const still = (t: Troupe): string => {
  const pole = (i: number): string => `<path d="M${n(lambX(t, i) - 12 * t.lamb.s)} ${n(t.lamb.y)}V${n(t.dragon.y + waveAt(i) * t.wave)}" stroke="${POLE}" stroke-width="${n(4.5 * t.lamb.s)}" stroke-linecap="round"/>`;
  const sheep = t.lambs.map((i): Spot => [LAMB, lambX(t, i), t.lamb.y + waveAt(i) * t.wave, t.lamb.s, true]);
  const body = dragon(t.dragon.x, t.dragon.y, t.dragon.s, t.dragon.n).map(({ spot: [p, x, y, s], i }): Spot => [p, x, y + waveAt(i) * t.wave, s]);
  const cut = "<!--桿子-->";
  const hang: Spot[] = [...t.lamps.flatMap(([x, y, s], i) => lamp(x, y, s, i)), ...t.strings.map(([x, y, s]): Spot => [CRACKER, x, y, s]), [DRUM, t.drum.x, t.drum.y, t.drum.s]];
  return all([...hang, ...sheep, ...body, ...lion(t.lion.x, t.lion.y, t.lion.s)], [hang.length, cut]).replace(cut, t.lambs.map(pole).join(""));
};
const open = (h: number): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-405 0 1200 ${h}" preserveAspectRatio="xMidYMax slice" width="100%" height="100%" style="display:block">`;

/** 首頁最上面（196 高）。 */
export const COVER_TROUPE: Troupe = {
  lamps: [[128, 30, 0.5], [184, 35, 0.5], [240, 36, 0.5], [296, 33, 0.5], [348, 27, 0.5], [-14, 30, 0.5], [-74, 34, 0.5], [-134, 30, 0.5], [414, 27, 0.5], [470, 33, 0.5], [530, 30, 0.5]],
  strings: [[20, 44, 0.72], [370, 44, 0.72]],
  dragon: { x: 92, y: 76, s: 1, n: 10 },
  lambs: [0.6, 3.1, 5.6],
  lamb: { y: 146, s: 0.66 },
  wave: 7,
  lion: { x: 314, y: 142, s: 0.56 },
  drum: { x: 42, y: 166, s: 0.62 },
};
export const COVER_BACK = `${open(196)}${street(-405, 795, 112, 196)}${rope(-405, 120, -6, 20)}${rope(100, 420, 8, 9)}${rope(400, 795, -6, 20)}</svg>`;
export const COVER = COVER_BACK.replace("</svg>", `${still(COVER_TROUPE)}</svg>`);
/** 大門（430 高）：龍在上面、獅子和鼓在最前面。燈籠掛在整個畫面的最上面，不在這裡。 */
export const GATE_TROUPE: Troupe = {
  lamps: [],
  strings: [[14, 60, 1.5], [376, 60, 1.5]],
  dragon: { x: 84, y: 112, s: 1.2, n: 9 },
  lambs: [0.6, 3.1, 5.6],
  lamb: { y: 222, s: 0.82 },
  wave: 9,
  lion: { x: 262, y: 340, s: 0.98 },
  drum: { x: 78, y: 358, s: 1.15 },
};
export const GATE_BACK = `${open(430)}${street(-405, 795, 236, 430, 1.55)}</svg>`;
