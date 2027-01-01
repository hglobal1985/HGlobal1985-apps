import { type Scenic, tile } from "../scenic/spec.ts";
import { wrap } from "../wrap.ts";

/** 一圈鋸齒的花瓣：康乃馨一層一層疊起來。 */
const ruffle = (r: number, n: number, turn: number): string =>
  `M${Array.from({ length: n * 2 }, (_, i) => { const a = ((i * 180) / n + turn) * (Math.PI / 180), k = i % 2 ? r : r * 0.9; return `${(Math.cos(a) * k).toFixed(1)} ${(Math.sin(a) * k).toFixed(1)}`; }).join("L")}Z`;
const bloom = (a: string, b: string, c: string): string => `<path d="${ruffle(11, 17, 0)}" fill="${a}"/><path d="${ruffle(8.4, 13, 12)}" fill="${b}"/><path d="${ruffle(5.6, 9, 4)}" fill="${a}"/><path d="${ruffle(3.6, 7, 20)}" fill="${c}"/>`;
const HEART = "M0 9C-4 5.500-9.500 1.500-9.200-3.200C-9-8.500-2.300-9.500 0-4C2.300-9.500 9-8.500 9.200-3.200C9.500 1.500 4 5.500 0 9Z";
const flower = (a: string, b: string, c: string): string => wrap(24, 24, `<g transform="translate(12 12)">${bloom(a, b, c)}</g>`);
const ROSE = flower("#D9526F", "#F08FA9", "#FFD3DC"), CREAM = flower("#F3C6B4", "#FFE9DF", "#FFFFFF");
const petal = wrap(24, 24, '<g transform="translate(12 12) rotate(24)"><path d="M0 9C-3 5-8 1-8-4L-5.500-6L-4-4.500L-2-7.500L0-5.500L2.400-7.500L4-4.500L6-6L8-3C8 1 3 5 0 9Z" fill="#F29BB0"/><path d="M0 9C0 3-1-2 0-5.500M0 9C2 4 4 0 4-4.500" stroke="#D9647E" stroke-width=".9" fill="none" opacity=".6"/></g>');
const heart = (c: string): string => wrap(24, 24, `<g transform="translate(12 12)"><path d="${HEART}" fill="${c}"/><path d="M-6-3Q-5.500-6-3-6" stroke="#fff" stroke-width="1.500" fill="none" stroke-linecap="round" opacity=".8"/></g>`);
const WATERING = wrap(32, 32, '<path d="M8 13h14l-1.500 14h-11z" fill="#F2A0B0"/><path d="M8 13h14l-.300 3H8.300z" fill="#D9526F"/><path d="M21 17l8-7 1.500 1.500L21.500 23z" fill="#D9526F"/><path d="M9 15C2 13 2 24 9.500 24" stroke="#D9526F" stroke-width="2" fill="none"/><path d="M15 24c-3-2-4-3.500-3.500-5 .6-1.700 2.800-1.500 3.500.3.700-1.800 2.900-2 3.500-.3.500 1.500-.5 3-3.500 5z" fill="#fff"/><path d="M12 13c0-5 6-5 6 0" stroke="#D9526F" stroke-width="1.800" fill="none"/>');
const VASE = wrap(32, 36, `<path d="M11 22h10c3 4 2 9-1 12h-8c-3-3-4-8-1-12z" fill="#FFF8F0" stroke="#D9B7A5" stroke-width=".8"/><path d="M10.500 24h11l.6 2.500H9.800z" fill="#D9526F"/><path d="M16 22V12M14 22L9 13M18 22l6-9" stroke="#6F9468" stroke-width="1.600"/><g transform="translate(9 11) scale(.5)">${bloom("#D9526F", "#F08FA9", "#FFD3DC")}</g><g transform="translate(23 11) scale(.5)">${bloom("#F3C6B4", "#FFE9DF", "#FFFFFF")}</g><g transform="translate(16 7) scale(.6)">${bloom("#B8365A", "#E36A85", "#FFC9D3")}</g>`);
const at = (x: number, y: number, s: number, body: string): string => `<g transform="translate(${x} ${y}) scale(${s})">${body}</g>`;
const scallop = (w: number, n: number, c: string): string => `<path d="M0 0H${w}V5${Array.from({ length: n }, () => `a${w / n / 2} ${w / n / 2.3} 0 0 1 ${-w / n} 0`).join("")}Z" fill="${c}"/>${Array.from({ length: n }, (_, i) => `<circle cx="${(i + 0.5) * (w / n)}" cy="8" r="1.300" fill="#D9647E" opacity=".55"/>`).join("")}`;

/** 五月「溫馨五月」：窗外一整片康乃馨花園，窗邊一束送給媽媽的花。風景在 scene.mjs。 */
export const SPEC: Scenic = {
  id: "carnation",
  title: "溫馨五月",
  v: 1,
  ink: "#9E2C4A",
  shade: "0 1px 0 #fff,0 0 10px #fff,0 0 4px #fff",
  ground: "#F7DACB",
  tag: ["rgba(255,251,245,.92)", "#9E2C4A"],
  bits: [ROSE, petal, CREAM, heart("#F08FA5")],
  air: { way: "fall", n: 9, size: [10, 17], day: 0.62, night: 0.45, use: [1, 1, 3, 1, 2], secs: 17 },
  lace: tile(66, 13, scallop(66, 3, "#FFE9E4")),
  hang: tile(96, 20, `${scallop(96, 4, "#FBE0DC")}${at(24, 8, 0.68, bloom("#D9526F", "#F08FA9", "#FFD3DC"))}${at(72, 8, 0.68, bloom("#F3C6B4", "#FFE9DF", "#FFFFFF"))}<path d="M34 8q5-6 11-3q-4 6-11 3M62 8q-5-6-11-3q4 6 11 3" fill="#7C9F76"/>`),
  pin: ROSE,
  walker: WATERING,
  goal: VASE,
  bar: "#F08FA5",
  badge: ROSE,
  chat: { light: ["#FBE4DC", "#FFF6EC"], dark: ["#21131A", "#351D26"] },
  deep: "linear-gradient(#5A1730,#8E2746 60%,#B04A64)",
  actors: [
    { svg: wrap(26, 34, '<path d="M8 32C0 24 14 18 7 6M18 32C10 22 24 16 17 2" fill="none" stroke="#fff" stroke-width="3.600" stroke-linecap="round" opacity=".8"/>'), box: [70, 100, 26, 34], move: "vsteam", secs: 4.5 },
    { name: "butterfly", box: [118, 20, 26, 24], move: "vdrift", secs: 9 },
    { svg: heart("#F08FA5"), box: [150, 70, 14, 14], move: "vfloat", secs: 8, late: -2 },
    { svg: heart("#FBB9C6"), box: [176, 84, 10, 10], move: "vfloat", secs: 10, late: -6 },
  ],
  toys: [
    { label: "按花束，花瓣會飄下來", box: [196, 10, 112, 176], sound: [{ from: 784, len: 0.7, type: "triangle", gain: 0.045 }, { from: 988, at: 0.1, len: 0.7, type: "triangle", gain: 0.045 }, { from: 1175, at: 0.2, len: 0.7, type: "triangle", gain: 0.045 }, { from: 1568, at: 0.32, len: 1, type: "triangle", gain: 0.045 }], act: "rain" },
    { label: "按茶杯，叮一聲", box: [30, 120, 92, 66], sound: [{ from: 2093, len: 0.9, gain: 0.05 }, { from: 5274, len: 0.3, gain: 0.015 }], act: "burst" },
    { label: "按寫給媽媽的卡片", box: [124, 84, 74, 90], sound: [{ from: 523, len: 0.5, type: "triangle", gain: 0.045 }, { from: 659, at: 0.14, len: 0.5, type: "triangle", gain: 0.045 }, { from: 1047, at: 0.28, len: 0.9, type: "triangle", gain: 0.045 }], act: "burst" },
  ],
};
