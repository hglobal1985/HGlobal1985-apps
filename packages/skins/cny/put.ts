/** 「賀新年」的圖怎麼擺在一起、怎麼起伏。每一頁都會載入，所以這裡不可以引用 big.ts、scene.ts。 */
import { CHUN, FU, JI, LANTERN, type Piece, XI, YANG } from "./pieces.ts";

export const n = (v: number): number => Math.round(v * 10) / 10;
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

/** 龍身體一節一節往後排，一節比一節晚一點點往上（看起來像波浪）。h＝波浪多高。 */
export const WAVE = { secs: 2.6, step: 0.19 } as const;
export const waveAt = (i: number): number => -Math.cos((i * WAVE.step * 2 * Math.PI) / WAVE.secs);

const LETTER = [CHUN, FU, YANG, JI, XI] as const;
/** 一盞燈籠，上面有字。 */
export const lamp = (x: number, y: number, s: number, i: number): Spot[] => [[LANTERN, x, y, s], [LETTER[i % LETTER.length]!, x, y, s]];
