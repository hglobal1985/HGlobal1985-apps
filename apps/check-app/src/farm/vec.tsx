/**
 * 向量素材（花園手帳風格，用 SVG 文字畫；杜杜龍 2026-12-01）。
 * 名稱和 art.ts 的像素素材一一對應：Sprite 在「花園手帳」風格下先找這裡，沒有就用像素素材頂替，所以可以慢慢補齊。
 * 規則：不用濾鏡（手機上的 SVG 不支援），陰影用多畫一層半透明圖形。
 */
import { SvgXml } from "react-native-svg";
import type { ArtName } from "./art";
import { CRAYON, crayonBannerXml } from "./crayon";
import { crayonLike, type ThemeId } from "./themes";

const INK = "#6a3a22";
const blossom = (x: number, y: number, r: number, c = "#ffc2dd", st = "#c8608a") =>
  `<g stroke="${st}" stroke-width="1.1" stroke-linejoin="round">${Array.from({ length: 5 }, (_, i) => `<circle cx="${x + r * 0.55 * Math.cos(i * 1.2566 - 1.57)}" cy="${y + r * 0.55 * Math.sin(i * 1.2566 - 1.57)}" r="${r * 0.46}" fill="${c}"/>`).join("")}<circle cx="${x}" cy="${y}" r="${r * 0.2}" fill="#ffe27a" stroke="none"/></g>`;
const rose = (x: number, y: number, r: number, c = "#ff6a8a", dk = "#c83a5a") =>
  `<g stroke="#7a2a3a" stroke-width="1.2"><circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/><circle cx="${x}" cy="${y}" r="${r * 0.62}" fill="none" stroke="${dk}" stroke-width="1.3"/><path d="M${x - r * 0.3} ${y} q${r * 0.3} ${-r * 0.4} ${r * 0.6} 0 q${-r * 0.3} ${r * 0.3} ${-r * 0.5} ${r * 0.1}" fill="none" stroke="${dk}" stroke-width="1.2"/></g>`;
const ell = (cx: number, cy: number, rx: number, ry: number, rot: number, f: string, s: string) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" transform="rotate(${rot} ${cx} ${cy})" fill="${f}" stroke="${s}" stroke-width="1.2"/>`;
const leaves = (n: number, r: number, f: string, s: string, len = 0.34, wid = 0.14, dist = 0.4) => Array.from({ length: n }, (_, i) => { const a = (360 / n) * i; const rad = (a * Math.PI) / 180; return ell(20 + r * dist * Math.cos(rad), 20 + r * dist * Math.sin(rad), r * len, r * wid, a, f, s); }).join("");

/** 俯視的花盆（40×40）：依狀態長出不同東西。 */
function pot(stage: "seed" | "sprout" | "bud" | "bloom" | "gold" | "wilt"): string {
  const r = 17;
  let s = `<circle cx="20" cy="${20 + 2.5}" r="${r}" fill="#000" opacity="0.16"/><circle cx="20" cy="20" r="${r}" fill="#d9805a" stroke="${INK}" stroke-width="2"/><circle cx="20" cy="20" r="${r * 0.82}" fill="#7a4a2a"/>`;
  if (stage === "seed") s += `<ellipse cx="20" cy="20" rx="4" ry="3" fill="#e6b84a" stroke="#8a5a14" stroke-width="1.4"/>`;
  if (stage === "sprout") s += leaves(3, r, "#6fd24a", "#2f7a22", 0.34, 0.15, 0.36);
  if (stage === "bud") s += leaves(4, r, "#6fd24a", "#2f7a22", 0.36, 0.14, 0.4) + `<circle cx="20" cy="20" r="4.5" fill="#ffb3c6" stroke="#c8608a" stroke-width="1.4"/>`;
  if (stage === "bloom") s += leaves(4, r, "#4fbf3a", "#2f7a22", 0.3, 0.12, 0.5) + rose(20, 20, 7.8);
  if (stage === "gold") s += leaves(4, r, "#4fbf3a", "#2f7a22", 0.3, 0.12, 0.5) + rose(20, 20, 7.8, "#ffd23a", "#c98a00");
  if (stage === "wilt") s += leaves(3, r, "#c8a24a", "#7a5a1a", 0.32, 0.12, 0.34) + `<circle cx="22" cy="22" r="3.6" fill="#b0907a" stroke="#6a4a3a" stroke-width="1.2"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">${s}</svg>`;
}
const star = (c: string, st: string) => `<path d="M20 4 l4.6 10 l11 1.2 l-8.2 7.4 l2.4 10.8 l-9.8 -5.6 l-9.8 5.6 l2.4 -10.8 l-8.2 -7.4 l11 -1.2z" fill="${c}" stroke="${st}" stroke-width="1.6" stroke-linejoin="round"/>`;
const wrap = (vb: string, inner: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}">${inner}</svg>`;

/** 紙盒（出貨箱，60×48）：牛皮紙盒加粉紅緞帶。 */
const box = wrap("0 0 60 48", `<ellipse cx="30" cy="44" rx="24" ry="3" fill="#000" opacity="0.15"/><path d="M8 18 L30 8 L52 18 L52 40 L30 46 L8 40z" fill="#d9ad74" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><path d="M8 18 L30 28 L52 18" fill="none" stroke="${INK}" stroke-width="2"/><path d="M30 28 V46" stroke="${INK}" stroke-width="2"/><path d="M30 8 L30 28" stroke="#e0527a" stroke-width="6"/><path d="M19 13 L41 23" stroke="#e0527a" stroke-width="0"/><path d="M30 10 q-10 -8 -14 -2 q4 8 14 2z M30 10 q10 -8 14 -2 q-4 8 -14 2z" fill="#ff8fb0" stroke="#b03a62" stroke-width="1.5"/><circle cx="30" cy="10" r="3" fill="#e0527a" stroke="#b03a62" stroke-width="1.2"/>`);
const gift = wrap("0 0 40 40", `<rect x="5" y="14" width="30" height="22" rx="3" fill="#bfe3ff" stroke="${INK}" stroke-width="2"/><rect x="3" y="9" width="34" height="8" rx="2" fill="#ffd0dc" stroke="${INK}" stroke-width="2"/><path d="M20 9 V36" stroke="#e0527a" stroke-width="5"/><path d="M20 9 q-9 -8 -12 -2 q3 7 12 2z M20 9 q9 -8 12 -2 q-3 7 -12 2z" fill="#ff8fb0" stroke="#b03a62" stroke-width="1.4"/>`);
const letter = wrap("0 0 40 30", `<rect x="3" y="3" width="34" height="24" rx="3" fill="#fff6e0" stroke="${INK}" stroke-width="2"/><path d="M3 5 L20 18 L37 5" fill="none" stroke="${INK}" stroke-width="2"/><path d="M20 21 q-6 -6 -3 -9 q3 -2 3 1 q0 -3 3 -1 q3 3 -3 9z" fill="#e0527a"/>`);
const trophy = wrap("0 0 40 40", `<path d="M10 6 h20 v10 q0 10 -10 12 q-10 -2 -10 -12z" fill="#ffd23a" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><path d="M10 9 q-8 0 -6 8 q2 5 8 5 M30 9 q8 0 6 8 q-2 5 -8 5" fill="none" stroke="${INK}" stroke-width="2"/><rect x="17" y="28" width="6" height="5" fill="#e0a21e" stroke="${INK}" stroke-width="1.6"/><rect x="11" y="33" width="18" height="5" rx="1" fill="#a9854f" stroke="${INK}" stroke-width="1.6"/><path d="M14 9 v10" stroke="#fff" stroke-width="2.5" opacity="0.6" stroke-linecap="round"/>`);
const tick = wrap("0 0 24 20", `<path d="M3 11 l6 6 l12 -14" fill="none" stroke="#3f8a2a" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`);
const gear = wrap("0 0 40 40", `<g fill="#c9d4dc" stroke="#6a7a88" stroke-width="2"><circle cx="20" cy="20" r="11"/>${Array.from({ length: 8 }, (_, i) => `<rect x="17.5" y="3" width="5" height="8" rx="1" transform="rotate(${i * 45} 20 20)"/>`).join("")}<circle cx="20" cy="20" r="11"/></g><circle cx="20" cy="20" r="4.5" fill="#fff6e0" stroke="#6a7a88" stroke-width="2"/>`);
const heart = wrap("0 0 36 32", `<path d="M18 29 C6 20 3 12 8 7 C12 3 17 5 18 10 C19 5 24 3 28 7 C33 12 30 20 18 29z" fill="#ff7aa0" stroke="#b03a62" stroke-width="2" stroke-linejoin="round"/>`);
const drop = wrap("0 0 30 40", `<path d="M15 3 q-11 15 -11 22 a11 11 0 0 0 22 0 q0 -7 -11 -22z" fill="#6ec3f0" stroke="#2f7aa8" stroke-width="2"/><path d="M9 26 q0 5 5 6" fill="none" stroke="#fff" stroke-width="2" opacity="0.8" stroke-linecap="round"/>`);
const sign = wrap("0 0 60 46", `<rect x="6" y="4" width="48" height="28" rx="4" fill="#fff6e0" stroke="${INK}" stroke-width="2"/><rect x="11" y="9" width="38" height="18" rx="2" fill="none" stroke="#e0527a" stroke-width="1.4" stroke-dasharray="4 3"/><rect x="26" y="32" width="8" height="12" fill="#a9854f" stroke="${INK}" stroke-width="1.6"/>`);
const bag = wrap("0 0 40 40", `<path d="M10 14 q10 -14 20 0 v20 q0 4 -4 4 h-12 q-4 0 -4 -4z" fill="#d9ad74" stroke="${INK}" stroke-width="2"/><path d="M13 14 q7 -9 14 0" fill="none" stroke="${INK}" stroke-width="2"/><rect x="14" y="22" width="12" height="8" rx="2" fill="#fff6e0" stroke="${INK}" stroke-width="1.6"/>`);
const pet = (kind: "cat" | "bunny" | "dog") => {
  const col = kind === "cat" ? "#f0a24a" : kind === "bunny" ? "#ffffff" : "#c98f5a";
  const ears = kind === "bunny" ? `<ellipse cx="14" cy="8" rx="4" ry="9" fill="${col}" stroke="${INK}" stroke-width="1.6"/><ellipse cx="26" cy="8" rx="4" ry="9" fill="${col}" stroke="${INK}" stroke-width="1.6"/><ellipse cx="14" cy="9" rx="1.8" ry="5.5" fill="#ffc6d4"/><ellipse cx="26" cy="9" rx="1.8" ry="5.5" fill="#ffc6d4"/>` : kind === "cat" ? `<path d="M9 14 L11 3 L19 10z M31 14 L29 3 L21 10z" fill="${col}" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>` : `<ellipse cx="9" cy="16" rx="5" ry="9" fill="#9a6a3a" stroke="${INK}" stroke-width="1.6"/><ellipse cx="31" cy="16" rx="5" ry="9" fill="#9a6a3a" stroke="${INK}" stroke-width="1.6"/>`;
  return wrap("0 0 40 40", `<ellipse cx="20" cy="37" rx="14" ry="2.5" fill="#000" opacity="0.15"/><ellipse cx="20" cy="29" rx="12" ry="9" fill="${col}" stroke="${INK}" stroke-width="1.8"/>${ears}<circle cx="20" cy="19" r="10.5" fill="${col}" stroke="${INK}" stroke-width="1.8"/><circle cx="16" cy="18" r="1.7" fill="${INK}"/><circle cx="24" cy="18" r="1.7" fill="${INK}"/><ellipse cx="20" cy="22" rx="2" ry="1.5" fill="#ff8fa8"/><ellipse cx="13" cy="22" rx="2.2" ry="1.4" fill="#ff9aae" opacity="0.7"/><ellipse cx="27" cy="22" rx="2.2" ry="1.4" fill="#ff9aae" opacity="0.7"/>`);
};
const rainbow = wrap("0 0 64 34", [["#e8402e", 31], ["#ff9a3a", 27.5], ["#ffd23a", 24], ["#6fd24a", 20.5], ["#63a0e0", 17]].map(([c, r]) => `<path d="M${32 - (r as number)} 32 a${r} ${r} 0 0 1 ${(r as number) * 2} 0" fill="none" stroke="${c}" stroke-width="3.6"/>`).join(""));
const flowers = wrap("0 0 48 24", [8, 24, 40].map((x, i) => `<path d="M${x} 24 V12" stroke="#3f8a2a" stroke-width="2"/>${blossom(x, 9, 7, ["#ffb3c6", "#fff", "#ffd3a0"][i])}`).join(""));
const farmer = wrap("0 0 40 60", `<ellipse cx="20" cy="57" rx="12" ry="2.5" fill="#000" opacity="0.15"/><rect x="10" y="30" width="20" height="24" rx="6" fill="#5a86d6" stroke="#2f4a8a" stroke-width="2"/><circle cx="20" cy="22" r="11" fill="#f6d2b6" stroke="#8a5a3a" stroke-width="1.8"/><path d="M4 20 q16 -18 32 0 q-16 -6 -32 0z" fill="#f0cc6a" stroke="#8a6a2a" stroke-width="1.6"/><ellipse cx="20" cy="18" rx="19" ry="4.5" fill="#f8de8a" stroke="#8a6a2a" stroke-width="1.6"/><path d="M12 28 q8 8 16 0 q-2 6 -8 6 q-6 0 -8 -6z" fill="#fff" stroke="#c8b890" stroke-width="1.2"/><circle cx="16" cy="23" r="1.6" fill="#3b2418"/><circle cx="24" cy="23" r="1.6" fill="#3b2418"/>`);
const house = wrap("0 0 64 56", `<ellipse cx="32" cy="53" rx="26" ry="3" fill="#000" opacity="0.15"/><rect x="8" y="24" width="48" height="28" rx="3" fill="#fff6e0" stroke="${INK}" stroke-width="2"/><path d="M3 26 L32 6 L61 26z" fill="#e0527a" stroke="#8f2a4a" stroke-width="2" stroke-linejoin="round"/><rect x="26" y="34" width="12" height="18" rx="2" fill="#a9854f" stroke="${INK}" stroke-width="1.6"/><rect x="12" y="30" width="10" height="10" fill="#bfe3ff" stroke="${INK}" stroke-width="1.6"/><rect x="42" y="30" width="10" height="10" fill="#bfe3ff" stroke="${INK}" stroke-width="1.6"/>`);

const COIN = wrap("0 0 32 32", blossom(16, 16, 13, "#ff9ec7", "#c8406a"));
export const VEC: Partial<Record<ArtName, string>> = {
  seed: pot("seed"), sprout: pot("sprout"), flower: pot("bud"), flowerGold: pot("gold"), tomato: pot("bloom"), wilt: pot("wilt"),
  coin: COIN, chest: box, gift, letter, trophy, tick, gear, heart, drop, sign, bag, farmer, house,
  star: wrap("0 0 40 40", star("#ffd95e", "#c98a00")),
  cat: pet("cat"), bunny: pet("bunny"), dog: pet("dog"), rainbow, flowers,
};

export function Vec({ name, width, height, theme }: { name: ArtName; width: number; height: number; theme?: ThemeId }) {
  const xml = (theme && crayonLike(theme) ? CRAYON[name] : undefined) ?? VEC[name];
  if (!xml) return null;
  return <SvgXml xml={xml} width={width} height={height} />;
}
export const hasVec = (name: ArtName, theme?: ThemeId): boolean => !!VEC[name] || (!!theme && crayonLike(theme) && !!CRAYON[name]);

/** 花園手帳：橫幅背景（玻璃溫室＋吊籃花＋木架盆花，360×152）。 */
export function bannerXml(colors: [string, string, string, string] = ["#e6f4ea", "#f4fbf6", "#9ec8b0", "#d9c7a3"]): string {
  const [bg, glass, line, floor] = colors;
  const pot = (x: number, c: string) => `<path d="M${x - 13} 112 h26 l-3 18 h-20z" fill="#d9805a" stroke="${INK}" stroke-width="1.6"/><rect x="${x - 15}" y="108" width="30" height="6" rx="2" fill="#d9805a" stroke="${INK}" stroke-width="1.6"/><path d="M${x} 108 V96" stroke="#3f8a2a" stroke-width="2.4"/>${blossom(x, 90, 9, c)}`;
  const basket = (x: number, c: string) => `<path d="M${x - 16} 20 L${x} 44 M${x + 16} 20 L${x} 44" stroke="#8a6a4a" stroke-width="1.4"/><path d="M${x - 17} 44 h34 q-4 14 -17 14 q-13 0 -17 -14z" fill="#c98f5a" stroke="#7a4a2a" stroke-width="1.6"/>${[-10, 0, 10].map((d, i) => blossom(x + d, 42 + (i % 2) * 3, 7, c)).join("")}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 152"><rect width="360" height="152" fill="${bg}"/><path d="M14 152 V66 Q14 8 180 8 Q346 8 346 66 V152z" fill="${glass}" stroke="${line}" stroke-width="2"/><g stroke="#fff" stroke-width="3" fill="none"><path d="M180 8 V152 M97 14 V152 M263 14 V152 M14 78 H346"/></g><path d="M14 152 V66 Q14 8 180 8 Q346 8 346 66 V152" fill="none" stroke="${line}" stroke-width="2"/><rect y="124" width="360" height="28" fill="${floor}"/><g stroke="#c4af88" stroke-width="1.2">${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<path d="M${i * 50} 124 v28"/>`).join("")}</g><rect x="14" y="128" width="332" height="6" rx="2" fill="#a8723a" stroke="#6a4222" stroke-width="1.4"/>${basket(262, "#ffb3c6")}${basket(322, "#ffd3a0")}${pot(150, "#ff9ec7")}${pot(196, "#fff")}${pot(242, "#ffd3a0")}${pot(288, "#c89aff")}${pot(334, "#ff8fa8")}</svg>`;
}
export function Banner({ height = 152, colors, theme }: { height?: number; colors?: [string, string, string, string]; theme?: ThemeId }) {
  return <SvgXml xml={theme && crayonLike(theme) ? crayonBannerXml() : bannerXml(colors)} width="100%" height={height} preserveAspectRatio="xMidYMax slice" />;
}

/** 花園手帳：登入畫面的花束（300×300）。 */
const BOUQUET = (() => {
  const fl: [number, number, string, string, number][] = [[150, 116, "#ff6a8a", "#c83a5a", 36], [100, 140, "#ffb3c6", "#d96a8a", 30], [200, 142, "#fff0c2", "#d9a84a", 30], [150, 168, "#c89aff", "#7a4ac0", 28]];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300"><path d="M150 286 L28 116 Q150 20 272 116z" fill="#fbe3ea" stroke="#e8b8c8" stroke-width="2"/><path d="M150 286 L70 128 M150 286 L150 70 M150 286 L230 128" stroke="#f0bfd0" stroke-width="2"/>${[0, 1, 2, 3, 4].map((i) => `<path transform="translate(${150 + (i - 2) * 14} 150) rotate(${-150 + i * 30}) scale(2)" d="M0 0 q14 -16 34 -6 q-8 18 -34 6z" fill="${i % 2 ? "#5aa24a" : "#3f8a3a"}" stroke="#2f6a2a" stroke-width="1"/>`).join("")}${[60, 240].map((x) => `<path d="M${x} 150 V96" stroke="#5a9a4a" stroke-width="2.4"/>${[0, 1, 2, 3, 4].map((i) => `<ellipse cx="${x + (i % 2 ? 4 : -4)}" cy="${100 + i * 9}" rx="3.6" ry="4.6" fill="#a98ae8"/>`).join("")}`).join("")}${fl.map(([x, y, c, d, r]) => rose(x, y, r, c, d)).join("")}${blossom(96, 186, 18, "#ffc2dd")}${blossom(206, 188, 18, "#ffd3a0")}<path d="M150 252 q-30 -26 -42 -6 q6 22 42 6z M150 252 q30 -26 42 -6 q-6 22 -42 6z" fill="#ff8fb0" stroke="#b03a62" stroke-width="2"/><circle cx="150" cy="252" r="8" fill="#e0527a" stroke="#b03a62" stroke-width="2"/><path d="M150 256 q-10 24 -20 38 M150 256 q10 24 20 38" stroke="#e0527a" stroke-width="9" fill="none" stroke-linecap="round"/></svg>`;
})();
export function Bouquet({ size = 220 }: { size?: number }) {
  return <SvgXml xml={BOUQUET} width={size} height={size} />;
}
