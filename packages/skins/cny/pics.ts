/** 「賀新年」用到的整張圖：個人資料卡、沒有封面時的風景、聊天室、天空、屋頂。零件在 pieces.ts，擺法在 scene.ts。 */
import { luck } from "./luck.ts";
import { LAMB, LANTERN } from "./pieces.ts";
import { all, lamp, type Spot } from "./put.ts";

const n = (v: number): number => Math.round(v * 10) / 10;
export const NIGHT = "linear-gradient(#2A071E, #5E0F22 52%, #A8302A)";
/** 一排翹起來的屋頂，底是平的：當影子用。 */
export const roofs = (from: number, to: number, y: number, tall: number, wide: number, seed: number): string => {
  let d = "";
  for (let x = from, i = seed; x < to; i++) {
    const w = wide * (0.8 + luck(i) * 0.5);
    const h = tall * (0.55 + luck(i, 78.233) * 0.45);
    const top = y - h;
    d += `M${n(x)} ${y}V${n(top + 7)}L${n(x - 4)} ${n(top + 6)}Q${n(x + w * 0.16)} ${n(top + 4)} ${n(x + w * 0.24)} ${n(top - 5)}H${n(x + w * 0.76)}Q${n(x + w * 0.84)} ${n(top + 4)} ${n(x + w + 4)} ${n(top + 6)}L${n(x + w)} ${n(top + 7)}V${y}z`;
    x += w + 1;
  }
  return d;
};
/** 亮著的窗。 */
const windows = (from: number, to: number, y: number, rows: number, seed: number): string => {
  let d = "";
  for (let x = from, i = seed; x < to; x += 9, i++) for (let r = 0; r < rows; r++) if (luck(i * 7 + r, 39.425) > 0.5) d += `M${n(x)} ${y - 8 - r * 11}h4.500v6h-4.500z`;
  return d;
};
/**
 * 個人資料卡的背景：和首頁同一條年街、另外畫的一張——三隻小羊靠右，左邊留給中心和職務的字，下面三分之一留給按鈕；寬的螢幕左邊多出房子。底色由放它的地方給（navBar）。
 */
export const CARD_STREET = (dark: boolean, left = -840): string => {
  const [far, near, ground] = dark ? ["#A63328", "#6E1716", "#4A0F12"] : ["#9A1F1B", "#74120F", "#560B0C"];
  const sheep = [222, 268, 314].map((x, i): Spot => [LAMB, x, 106 - (i % 2) * 4, 0.46]);
  const lights = Array.from({ length: Math.ceil((340 - left) / 74) }, (_, i) => lamp(300 - i * 74, 16 + (i % 2) * 6, 0.46, i)).flat();
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${left} 0 ${360 - left} 200" preserveAspectRatio="xMaxYMax slice" width="100%" height="100%" style="display:block"><path d="M${left} 0Q${n((left + 360) / 2)} 16 360 0" fill="none" stroke="#FFB070" stroke-opacity=".4"/><path d="${roofs(left, 360, 116, 66, 58, 3)}" fill="${far}"/><path d="${roofs(left, 360, 118, 36, 70, 21)}" fill="${near}"/><path d="${windows(left, 360, 114, 1, 5)}" fill="#FFC873" opacity=".8"/><path d="M${left} 116H360V200H${left}z" fill="${ground}"/>${all([...lights, ...sheep])}</svg>`;
};
/** 一隻只有影子的小羊，朝右。 */
const shade = (x: number, y: number, s: number, flip = false): string => `<g transform="translate(${x} ${y})scale(${flip ? -s : s} ${s})"><path d="M-20 0a9 9 0 0 1-3-17a11 11 0 0 1 15-9a12 12 0 0 1 18 0a10 10 0 0 1 9 9a9 9 0 0 1-3 17zM-15-2h5V12h-5zM7-2h5V12h-5zM20-30q12-3 13 7q0 10-9 10t-9-10q0-6 5-7z"/><path d="M21-28q-9-3-11 4q6 3 11 0z"/></g>`;
/** 遠遠的年街和三隻小羊：墊在聊天室的字後面，顏色很淡。 */
export const CHAT_STREET = (dark: boolean): string => {
  const [far, near, ink] = dark ? ["#35151A", "#43201C", "#5A2B22"] : ["#F3CDB8", "#F7DCC9", "#EDBFA6"];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-270 0 930 130" preserveAspectRatio="xMidYMax slice" width="100%" height="100%" style="display:block;overflow:visible"><path d="${roofs(-270, 660, 112, 78, 66, 7)}" fill="${far}"/><path d="${roofs(-270, 660, 116, 36, 80, 29)}" fill="${near}"/><path d="M-270 112H660V130H-270z" fill="${near}"/><g fill="${ink}">${shade(132, 104, 0.9)}${shade(186, 106, 0.9)}${shade(240, 104, 0.9)}</g></svg>`;
};
/** 小樹卡、通行證抬頭最下面那一排屋頂的影子。 */
export const LOW_ROOFS = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-400 0 1200 60" preserveAspectRatio="xMidYMax slice" width="100%" height="100%" style="display:block"><path d="${roofs(-400, 800, 60, 46, 56, 4)}" fill="#7A1D20"/><path d="${roofs(-400, 800, 60, 27, 72, 23)}" fill="#430C14"/><path d="${windows(-400, 800, 58, 1, 9)}" fill="#FFC873" opacity=".75"/></svg>`;
/** 一盞燈籠（有字）。i＝春福羊吉喜的第幾個。 */
export const LAMP = (i: number): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${LANTERN.slice(0, 4).join(" ")}" width="100%" height="100%" style="display:block">${all(lamp(0, 0, 1, i))}</svg>`;
