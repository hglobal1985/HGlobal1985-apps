/**
 * 訪客推薦加入會員頁的耶誕樹（佈景「雪夜耶誕」）：和平常那棵（tree.ts）一樣大、同一個位置，五顆果實變成掛在樹上的彩球。
 * 澆水的小人戴上聖誕帽。打包時存成一張圖檔，滑到前兩頁才下載。
 */
import { SPOTS } from "../../../apps/app/stage/view/tree.ts";

const X = 195;
const GREEN = ["#1F6B45", "#27794F", "#2F8A5B"];
/** 一層樹：半寬、頂、底。下緣一垂一垂的，上面積雪。 */
function tier(i: number, w: number, top: number, low: number): string {
  const h = low - top;
  const n = 6;
  const hem = (up: number) => Array.from({ length: n }, (_, k) => `Q${(X - w + ((k + 0.5) * 2 * w) / n).toFixed(1)} ${low + 15 - up} ${(X - w + ((k + 1) * 2 * w) / n).toFixed(1)} ${low - up}`).join("");
  const back = Array.from({ length: n }, (_, k) => `Q${(X + w - ((k + 0.5) * 2 * w) / n).toFixed(1)} ${low - (k % 2 ? 17 : 5)} ${(X + w - ((k + 1) * 2 * w) / n).toFixed(1)} ${low - (k === n - 1 ? 0 : 10)}`).join("");
  return `<path d="M${X} ${top}C${X - w * 0.24} ${top + h * 0.5} ${X - w * 0.7} ${low - h * 0.16} ${X - w} ${low}${hem(0)}C${X + w * 0.7} ${low - h * 0.16} ${X + w * 0.24} ${top + h * 0.5} ${X} ${top}Z" fill="${GREEN[i]}"/><path d="M${X - w} ${low}${hem(0)}${back}Z" fill="#F4F9FD"/><path d="M${X - w * 0.36} ${top + h * 0.5}q${w * 0.16} ${-h * 0.12} ${w * 0.22} ${-h * 0.3}q${w * 0.04} ${h * 0.2} ${-w * 0.22} ${h * 0.3}z" fill="#fff" opacity=".5"/>`;
}
const LAMPS = [[120, 480, 0], [160, 470, 1], [246, 474, 2], [292, 482, 0], [336, 486, 1], [70, 486, 2], [128, 386, 1], [196, 356, 2], [268, 392, 0], [262, 324, 1], [182, 262, 0], [204, 218, 2], [276, 300, 2], [116, 340, 0]] as const;
const LAMP = ["#F5C842", "#E5484F", "#7CC4F0"];
const box = (x: number, y: number, w: number, h: number, a: string, b: string) => `<path d="M${x} ${y}h${w}v${h}h-${w}z" fill="${a}"/><path d="M${x + w / 2 - 3} ${y}h6v${h}h-6zM${x + w / 2} ${y}c-14-16-22-3-2 0zM${x + w / 2} ${y}c14-16 22-3 2 0z" fill="${b}"/>`;

export function treeXmasSvg(): string {
  const star = Array.from({ length: 10 }, (_, i) => [i % 2 ? 10 : 23, (i * Math.PI) / 5] as const).map(([r, a]) => `${(X + Math.sin(a) * r).toFixed(1)} ${(184 - Math.cos(a) * r).toFixed(1)}`).join("L");
  const caps = SPOTS.map(([x, y, r]) => `<path d="M${x} ${y - r - 2}v-9" stroke="#F5C842" stroke-width="2.5"/><circle cx="${x}" cy="${y - r - 13}" r="3.5" fill="none" stroke="#F5C842" stroke-width="2.5"/><path d="M${x - 7} ${y - r + 3}v-8h14v8z" fill="#D9A51F"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 158 390 442"><ellipse cx="195" cy="588" rx="170" ry="16" fill="#CFDDE8"/><path d="M180 490h30l6 98h-42z" fill="#7A5230"/>${tier(0, 166, 330, 505)}${tier(1, 138, 250, 415)}${tier(2, 98, 180, 320)}<path d="M64 470q130 44 262 0M88 388q108 40 214 0M122 304q76 28 146 0" fill="none" stroke="#F5C842" stroke-width="2.5" opacity=".8"/>${LAMPS.map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="10" fill="${LAMP[c]}" opacity=".25"/><circle cx="${x}" cy="${y}" r="5" fill="${LAMP[c]}"/>`).join("")}<path d="M${star}Z" fill="#F5C842" stroke="#D9A51F" stroke-width="2" stroke-linejoin="round"/>${caps}${box(262, 548, 40, 36, "#C8303B", "#F5C842")}${box(308, 558, 34, 26, "#3C7FB5", "#FFFFFF")}<g transform="translate(96 520)"><ellipse cy="62" rx="40" ry="7" fill="#BFD2E0"/><path d="M-14 60l4-26h20l4 26z" fill="#2B3A33"/><rect x="-18" width="36" height="42" rx="14" fill="#C8303B"/><path d="M-18 30h36v6h-36z" fill="#1D2A22"/><path d="M-4 29h8v8h-8z" fill="#F5C842"/><circle cy="-16" r="18" fill="#FFD9B8"/><path d="M-19-18C-20-38-2-46 12-38c10 2 16 10 16 20-4-5-8-7-13-7 3 3 4 5 4 9z" fill="#D43B45"/><rect x="-22" y="-23" width="44" height="9" rx="4.5" fill="#fff"/><circle cx="28" cy="-16" r="6" fill="#fff"/><circle cx="-6" cy="-9" r="2.3" fill="#3B2A20"/><circle cx="7" cy="-9" r="2.3" fill="#3B2A20"/><path d="M-5-3q6 5 11 0" stroke="#3B2A20" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M14 10l22 8" stroke="#C8303B" stroke-width="10" stroke-linecap="round"/><circle cx="37" cy="18" r="5" fill="#fff"/><path d="M36 2h24l3 26h-30z" fill="#2F8A5B"/><path d="M36 6q-14 2-8 18" stroke="#2F8A5B" stroke-width="4" fill="none"/><path d="M60 22L80 4" stroke="#2F8A5B" stroke-width="6" stroke-linecap="round"/><path d="M74-2l12 11" stroke="#2F8A5B" stroke-width="5" stroke-linecap="round"/></g></svg>`;
}
