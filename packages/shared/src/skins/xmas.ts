/**
 * 「雪夜耶誕」的顏色、小圖和耶誕樹：App（packages/kit/src/skin/xmas）和伺服器先畫的外框（apps/app/stage/view/skins.ts、real/home.ts）
 * 用同一份，接手時才看不出來。全部自己畫的，沒有圖檔。
 */
export const XMAS_LIGHT = { background: "#F2F6FA", surfaceMuted: "#E8EFF5", border: "#D6E0E9", track: "#D6E0E9", navBar: "#A31D28" } as const;
export const XMAS_DARK = { background: "#0D141C", surface: "#17212B", surfaceMuted: "#212D39", border: "#324252", track: "#324252", bar: "#17212B", tabBar: "#121A23", navBar: "#7A1822" } as const;

const picture = (w: number, h: number, body: string): string => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`)}`;
/** 積在分頁列、卡片上緣的雪：左右接得起來，橫著一直重複。 */
export const SNOW = { w: 96, h: 9, src: picture(96, 9, '<path d="M0 0H96V4C90 4 89 8 81 8S71 4 63 4 54 9 43 9 32 5 24 5 14 7 9 7 4 4 0 4Z" fill="#fff"/>') } as const;
export const SNOW_DARK = { w: 96, h: 9, src: SNOW.src.replace("%23fff", "%23D5E1EC") } as const;
/** 左側欄右邊的拐杖糖條紋。 */
export const CANDY_EDGE = "repeating-linear-gradient(135deg,#fff 0 7px,#D8434E 7px 14px)";
/** 一串彩色小燈（卡片上緣）。 */
export const LIGHTS = {
  w: 116,
  h: 14,
  src: picture(116, 14, `<path d="M0 1Q29 11 58 1Q87 11 116 1" fill="none" stroke="#2C6B49" stroke-width="1.6"/>${([[10, 3.8, "#F5C842"], [29, 6, "#C8303B"], [48, 3.8, "#3FA66B"], [68, 3.8, "#4A90C2"], [87, 6, "#F5C842"], [106, 3.8, "#C8303B"]] as const).map(([x, y, c]) => `<ellipse cx="${x}" cy="${y + 2.4}" rx="2.3" ry="3" fill="${c}"/>`).join("")}`),
} as const;

/** 耶誕樹的一筆：fill 填滿、line 描邊；glow＝會一閃一閃的燈。 */
export type Stroke = { d: string; fill?: string; line?: string; glow?: 1 | 2 | 3 };
const dot = (x: number, y: number, r: number): string => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
const star = (x: number, y: number, r: number): string => `M${Array.from({ length: 10 }, (_, i) => [i % 2 ? r * 0.45 : r, (i * Math.PI) / 5] as const).map(([k, a]) => `${(x + Math.sin(a) * k).toFixed(1)} ${(y - Math.cos(a) * k).toFixed(1)}`).join("L")}Z`;
/** 三層的位置（下面到上面）：半寬、底、頂。 */
const TIERS = [[34, 118, 78], [27, 98, 64], [20, 79, 47]] as const;
const GREENS = ["#1F6B45", "#27794F", "#2F8A5B"] as const;
const tier = (i: 0 | 1 | 2): Stroke[] => {
  const [w, low, top] = TIERS[i];
  const [l, r] = [96 - w, 96 + w];
  const hem = (up: number) => `${l + up} ${low - up}Q${96 - w * 0.68} ${low + 6 - up} ${96 - w * 0.34} ${low + 1 - up}Q96 ${low + 8 - up} ${96 + w * 0.34} ${low + 1 - up}Q${96 + w * 0.68} ${low + 6 - up} ${r - up} ${low - up}`;
  // 樹葉的下緣是三個圓弧，雪積在下緣；肩膀上再各一小片。
  return [
    { d: `M96 ${top}C${96 - w * 0.3} ${top + 16} ${l + 8} ${low - 8} ${hem(0)}C${r - 8} ${low - 8} ${96 + w * 0.3} ${top + 16} 96 ${top}Z`, fill: GREENS[i] },
    { d: `M${hem(0)}L${r - 4} ${low - 4}Q${96 + w * 0.7} ${low - 1} ${96 + w * 0.5} ${low - 6}Q${96 + w * 0.2} ${low + 4} 96 ${low - 1}Q${96 - w * 0.2} ${low + 4} ${96 - w * 0.5} ${low - 6}Q${96 - w * 0.7} ${low - 1} ${l + 4} ${low - 4}Z`, fill: "#F4F9FD" },
  ];
};
/** 掛在每一層上的燈和彩球。 */
const LAMPS: readonly { from: number; d: string; fill: string; glow?: 1 | 2 | 3 }[] = [
  { from: 0, d: dot(84, 112, 2.6), fill: "#F5C842", glow: 1 },
  { from: 0, d: dot(108, 111, 2.6), fill: "#E5484F", glow: 2 },
  { from: 1, d: dot(96, 102, 2.6), fill: "#7CC4F0", glow: 3 },
  { from: 1, d: dot(87, 92, 2.4), fill: "#E5484F", glow: 2 },
  { from: 2, d: dot(105, 90, 2.4), fill: "#F5C842", glow: 1 },
  { from: 2, d: dot(95, 73, 2.3), fill: "#7CC4F0", glow: 3 },
  { from: 3, d: dot(73, 118, 4), fill: "#C8303B" },
  { from: 3, d: dot(119, 118, 4), fill: "#F5C842" },
  { from: 4, d: dot(76, 98, 3.6), fill: "#F5C842" },
  { from: 4, d: dot(116, 98, 3.6), fill: "#C8303B" },
];
/** 長到最大：樹下多兩個禮物。 */
const GIFTS: readonly Stroke[] = [
  { d: "M62 120h17v13h-17z", fill: "#C8303B" },
  { d: "M69 120h3.4v13h-3.4zM70.700 120c-6-7-9-1-1-0zM70.700 120c6-7 9-1 1-0z", fill: "#F5C842" },
  { d: "M114 122h15v11h-15z", fill: "#3C7FB5" },
  { d: "M120 122h3v11h-3zM121.500 122c-6-6-8-1-1-0zM121.500 122c6-6 8-1 1-0z", fill: "#FFFFFF" },
];
/** 腳下的雪堆（不跟著長大）。 */
export const XMAS_SNOW = [{ cx: 96, cy: 132, rx: 40, ry: 9.5, fill: "#CFDDE8" }, { cx: 96, cy: 130, rx: 34, ry: 7, fill: "#F7FBFE" }] as const;
/** 第幾階（0～5）的樹要畫哪些：一層 → 兩層 → 三層 → 彩球 → 更多彩球 → 禮物；星星一直在最上面。 */
export function xmasTree(stage: number): Stroke[] {
  const n = Math.min(3, Math.max(0, stage) + 1);
  const top = TIERS[n - 1]![2];
  return [
    { d: "M92 114h8v17h-8z", fill: "#7A5230" },
    ...([0, 1, 2] as const).slice(0, n).flatMap(tier),
    ...LAMPS.filter((x) => stage >= x.from),
    { d: star(96, top - 2, stage >= 5 ? 9 : 7), fill: "#F5C842", line: "#D9A51F" },
    ...(stage >= 5 ? GIFTS : []),
  ];
}
/** 和小樹一樣，從土的位置往上長（packages/shared/src/walk/tree-shape.ts 的 treeGrow）。小的時候只有一層，放大一點才看得清楚。 */
export const xmasGrow = (stage: number): string => `translate(96 130) scale(${[1.12, 1.08, 1.02, 1.05, 1.08, 1.1][Math.min(5, Math.max(0, Math.floor(stage)))]}) translate(-96 -130)`;
/** 燈一閃一閃：三組輪流，不會一起亮一起暗。用一格一格變的（steps），手機不用每一刻都重畫。 */
export const TWINKLE = "@keyframes hgtw{50%{opacity:.35}}.tw1,.tw2,.tw3{animation:hgtw 2.4s steps(3) infinite}.tw2{animation-delay:-.8s}.tw3{animation-delay:-1.6s}@media(prefers-reduced-motion:reduce){.tw1,.tw2,.tw3{animation:none}}";
