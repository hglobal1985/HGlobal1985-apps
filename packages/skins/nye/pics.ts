/** 「台北 101 煙火夜」的小圖（全部自己畫的向量圖）。data-x＝會動的地方，怎麼動寫在 moves.ts。 */
import { wrap } from "../wrap.ts";
import { crowd, luck, nanshan, river, skyline, tower, wheel } from "./city.ts";

const ring = (n: number, draw: (i: number) => string): string => Array.from({ length: n }, (_, i) => `<g transform="rotate(${((i * 360) / n).toFixed(1)})">${draw(i)}</g>`).join("");
/** 一朵煙火：外圈長的線、裡面短的線，尾巴一顆亮點。a、b＝兩個顏色。 */
export const boom = (a: string, b: string): string =>
  wrap(100, 100, `<g transform="translate(50 50)" stroke-linecap="round"><g stroke="${a}" stroke-width="1.500">${ring(18, (i) => `<path d="M0${i % 2 ? -17 : -21}V${i % 2 ? -37 : -43}"/>`)}</g><g fill="${a}">${ring(18, (i) => `<circle cy="${i % 2 ? -40 : -47}" r="1.700"/>`)}</g><g stroke="${b}" stroke-width="1.300">${ring(12, () => '<path d="M0-8V-19"/>')}</g><g fill="${b}">${ring(12, () => '<circle cy="-25" r="1.500"/>')}</g><circle r="4" fill="#fff" opacity=".9"/></g>`);
/** 晚上的煙火（放在深色的天空）、白天的煙火（放在淺色的頁面，顏色深一點才看得到）。 */
export const BOOMS = [boom("#FFD66B", "#FFF3D0"), boom("#FF8AB0", "#FFD66B"), boom("#8FE8FF", "#FFFFFF"), boom("#C9B6FF", "#FF9D8C"), boom("#FFF1C9", "#FFB35C")] as const;
export const DAY_BOOMS = [boom("#E0A21B", "#F2C14E"), boom("#E2548A", "#F0A93A"), boom("#2FA9CC", "#7B6BE0"), boom("#8467DB", "#E2548A"), boom("#F0A93A", "#E2548A")] as const;
/** 往上衝的那一道光。 */
export const ROCKET = wrap(6, 60, '<path d="M3 0L5 10L3.500 58H2.500L1 10z" fill="#FFD58A" opacity=".55"/><path d="M3 0L4.300 8L3 30L1.700 8z" fill="#fff"/>');
/** 四個角的亮光。顏色跟著外面的 color。 */
export const SPARK = wrap(24, 24, '<path d="M12 0C12.800 8 16 11.200 24 12C16 12.800 12.800 16 12 24C11.200 16 8 12.800 0 12C8 11.200 11.200 8 12 0z" fill="currentColor"/>');
export const RIBBON = wrap(24, 24, '<path d="M3 20C9 20 5 13 11 13S13 5 21 4" stroke="currentColor" stroke-width="3.400" fill="none" stroke-linecap="round"/>');
export const DOT = wrap(12, 12, '<circle cx="6" cy="6" r="5" fill="currentColor"/>');
/** 仙女棒。 */
export const SPARKLER = wrap(40, 40, `<path d="M4 37L22 17" stroke="#C9B6FF" stroke-width="2.200" stroke-linecap="round"/><g transform="translate(25 14)"><circle r="13" fill="#FFD66B" opacity=".22"/><g stroke="#FFD66B" stroke-width="1.700" stroke-linecap="round">${ring(12, (i) => `<path d="M0-4V${i % 2 ? -9 : -13}"/>`)}</g><circle r="3.600" fill="#fff"/></g>`);
/** 拉炮：喇叭筒噴出彩帶。 */
export const POPPER = wrap(40, 40, '<path d="M4 37L14 15L26 27z" fill="#5A4FC0"/><path d="M8.500 27L17 34M11.500 20.500L22 30" stroke="#FFD66B" stroke-width="2.400"/><ellipse cx="20" cy="21" rx="9" ry="3.400" transform="rotate(45 20 21)" fill="#FFD66B"/><path d="M20 17C20 10 25 11 24 4M24 20C30 20 29 14 36 15" stroke="#FF6F91" stroke-width="2.400" fill="none" stroke-linecap="round"/><g fill="#6FE3FF"><circle cx="30" cy="8" r="2"/><circle cx="35" cy="22" r="1.800"/><circle cx="14" cy="8" r="1.800"/></g><g fill="#FFD66B"><circle cx="34" cy="4" r="1.800"/><circle cx="28" cy="27" r="1.800"/><circle cx="19" cy="4" r="1.500"/></g>');
/** 單獨一座 101（課程路線的終點）。 */
export const TOWER = wrap(40, 100, tower(20, 99, 92));

/** 首頁最上面：河對岸的 101、摩天輪、大樓，近的山坡上一群人在看。手機看得到中間 390，寬的螢幕兩邊還有。天空是透明的，煙火放在後面。 */
export const CITY = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-405 0 1200 196" preserveAspectRatio="xMidYMax slice" width="100%" height="100%" style="display:block">${skyline(-405, 795, 146, 78, 17, "#473A80", 3, 0.3)}${wheel(50, 110, 23)}${skyline(-405, 795, 147, 52, 20, "#2C2360", 41, 0.42)}${nanshan(228, 147, 80)}${tower(195, 147, 134)}${skyline(-405, 795, 148, 27, 24, "#19123F", 87, 0.5)}${river(-405, 795, 147, 40)}${crowd(-405, 795, 184, 0.5)}<path d="M-405 178Q-300 168-200 176T0 175T195 172T390 176T600 170T795 177V196H-405z" fill="#0B0820"/><path d="M-405 178Q-300 168-200 176T0 175T195 172T390 176T600 170T795 177" fill="none" stroke="#FFB07A" stroke-width="1" opacity=".45"/></svg>`;
/** 大門：同一座城市畫成直的，101 在正中間，高高站著。 */
export const GATE_CITY = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-405 0 1200 430" preserveAspectRatio="xMidYMax slice" width="100%" height="100%" style="display:block">${skyline(-405, 795, 336, 170, 27, "#473A80", 5, 0.26)}${wheel(62, 268, 44)}${skyline(-405, 795, 338, 112, 32, "#2C2360", 47, 0.36)}${nanshan(262, 338, 172)}${tower(195, 338, 300)}${skyline(-405, 795, 340, 56, 36, "#19123F", 93, 0.44)}${river(-405, 795, 338, 70)}${crowd(-405, 795, 404, 0.94)}<path d="M-405 398Q-300 382-200 394T0 392T195 386T390 394T600 384T795 396V430H-405z" fill="#0B0820"/><path d="M-405 398Q-300 382-200 394T0 392T195 386T390 394T600 384T795 396" fill="none" stroke="#FFB07A" stroke-width="1.400" opacity=".5"/></svg>`;
const art = (dx: number, dy: number, s: number, svg: string): string => `<g transform="translate(${dx} ${dy}) scale(${s})">${svg.replace(/^<svg[^>]*>|<\/svg>$/g, "")}</g>`;
/**
 * 個人資料卡的背景：和首頁同一個城市、另外畫的一張——101 靠右，左邊留給中心和職務的字；寬的螢幕左邊多出大樓。底色由放它的地方給（navBar）。
 */
export const CARD_CITY = (dark: boolean, left = -840): string => {
  const [far, near, ground] = dark ? ["#4A41A6", "#3B338C", "#2A2468"] : ["#3A3382", "#211B58", "#15103F"];
  const stars = [[24, 22, 1.3], [96, 44, 0.9], [150, 14, 1.5], [206, 50, 1], [-40, 34, 1.2], [-150, 20, 1.5], [-270, 46, 1], [-400, 18, 1.3], [-560, 40, 1.1], [-700, 22, 1.4]].filter(([x]) => x! > left).map(([x, y, r], i) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#FFE9B0"${i % 2 ? ` data-x="nb${(i % 3) + 1}"` : ""}/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${left} 0 ${360 - left} 200" preserveAspectRatio="xMaxYMax slice" width="100%" height="100%" style="display:block">${stars}${art(196, 10, 0.62, BOOMS[1])}${art(300, 2, 0.5, BOOMS[2])}${art(120, 34, 0.34, BOOMS[0])}${skyline(left, 360, 150, 62, 27, far, 11, 0.24)}${wheel(200, 124, 18)}${nanshan(312, 152, 78)}${tower(278, 152, 128)}${skyline(left, 360, 152, 34, 30, near, 61, 0.38)}<path d="M${left} 152H360V200H${left}z" fill="${ground}"/></svg>`;
};
/** 遠遠的城市：墊在聊天室的字後面，顏色很淡。 */
export const CHAT_CITY = (dark: boolean): string => {
  const [far, near, ink] = dark ? ["#1E1A48", "#28235C", "#3A3480"] : ["#C3BBE8", "#D5CFF0", "#AFA5DF"];
  const w = 130 * 0.125;
  const y = 112;
  const silhouette = `M195 0l1.500 14h3l1 6h-11l1-6h3zM${195 - w * 0.5} ${y - 92}h${w}v6h-${w}z${Array.from({ length: 8 }, (_, i) => { const low = y - 28 - i * 7.6; return `M${195 - w * 0.43} ${low}L${195 - w * 0.66} ${low - 7.2}h${w * 1.32}L${195 + w * 0.43} ${low}z`; }).join("")}M${195 - w * 0.9} ${y}L${195 - w * 0.56} ${y - 28}h${w * 1.12}L${195 + w * 0.9} ${y}z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-270 0 930 130" preserveAspectRatio="xMidYMax slice" width="100%" height="100%" style="display:block;overflow:visible">${skyline(-270, 660, y, 62, 19, far, 7, 0)}<path d="${silhouette}" fill="${ink}"/>${skyline(-270, 660, y + 4, 30, 24, near, 29, 0)}<path d="M-270 ${y}H660V130H-270z" fill="${near}"/></svg>`;
};
/** 同一種城市，600 寬、可以一直往旁邊接（升級中那一頁整個寫在網頁裡，要小）。 */
export const TILE_CITY = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="92" viewBox="0 0 400 60" preserveAspectRatio="none">${skyline(0, 400, 60, 44, 15, "#3B2F78", 21, 0.2)}${skyline(0, 400, 60, 24, 18, "#231B58", 71, 0.28)}</svg>`;
/** 小樹卡、通行證抬頭最下面那一排大樓的影子。 */
export const LOW_CITY = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-400 0 1200 60" preserveAspectRatio="xMidYMax slice" width="100%" height="100%" style="display:block">${skyline(-400, 800, 60, 44, 15, "#3B2F78", 21, 0.2)}${skyline(-400, 800, 60, 24, 18, "#231B58", 71, 0.28)}</svg>`;
const star = (i: number): string => `<circle cx="${Math.round(luck(i) * 400)}" cy="${Math.round(6 + luck(i, 78.233) * 80)}" r="${(0.7 + luck(i, 39.425) * 0.9).toFixed(1)}" fill="#FFF6D6"${i % 2 ? ` data-x="nb${(i % 3) + 1}"` : ""} opacity=".8"/>`;
export const STARS = wrap(400, 90, Array.from({ length: 16 }, (_, i) => star(i)).join("")).replace("<svg ", '<svg preserveAspectRatio="xMidYMin slice" ');
export const NIGHT = "linear-gradient(#0B0F36, #2A2468 58%, #7A4480)";
