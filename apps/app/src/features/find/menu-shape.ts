/**
 * 找課的版面全部用算的（純計算，測試看 tests/find-menu.test.ts）：左邊一格多高、右邊一排放幾張封面、每一區從哪裡開始。
 * 先算好的好處：左邊和右邊一定對齊、捲到哪一區不用量畫面、長清單只畫附近的也不會跳。
 */
import type { MenuTile } from "@shared/walk/find.ts";

export type Room = {
  /** 工具列下面、主選單上面，整塊多寬多高。 */
  width: number;
  height: number;
  large: boolean;
  /** 字放得很大。 */
  big: boolean;
  fs: (n: number) => number;
  sz: (n: number) => number;
  /** 一段字大約幾個字寬（@kit/ui/fit-line.ts 的 lineWidth）。 */
  em: (text: string) => number;
};
export type RailLook = "tall" | "flat" | "side";
export type Shape = {
  /** 左邊。look：tall 圖示、名稱、數字三行；flat 圖示和數字同一行；side 橫的一列（平板、電腦）。 */
  rail: { w: number; row: number; look: RailLook; name: number; note: number; icon: number; lines: number; total: number; /** 十區一次放得下，不用捲。 */ fits: boolean };
  /** 右邊有多寬。 */
  pane: number;
  view: number;
  /** 第一個畫面：每一區一排封面。 */
  over: { n: number; w: number; h: number; gap: number; pad: number; total: number };
  /** 往下滑以後，每一區的格子。 */
  cell: { cols: number; w: number; cover: number; name: number; size: number; note: number; step: number; gap: number; pad: number };
  /** 章名多高。 */
  head: number;
};
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** 還不知道有哪幾區之前，先照十個四個字的名稱排。 */
const GUESS: readonly string[] = Array.from({ length: 10 }, () => "課程活動");
export function shapeOf(r: Room, titles: readonly string[]): Shape {
  const list = titles.length ? titles : GUESS;
  const n = list.length;
  // 平板、電腦橫著排：圖示、最長的那個名稱、四位數的數量剛好放得下（字很大時名稱排兩行）。
  const longest = Math.max(...list.map(r.em)) + 0.3;
  const wide = Math.min(r.sz(26), 40) + 46 + r.fs(16) * (r.big ? Math.max(3.3, longest / 2 + 0.6) : longest) + r.fs(13) * 2.9;
  const w = Math.round(r.large ? clamp(wide, 150, Math.max(150, r.width * 0.36)) : r.big ? clamp(r.width * 0.35, 118, 150) : clamp(r.width * 0.277, 92, 120));
  // 字很大的時候，名稱最多兩行、一行三個字：再大就會把右邊的封面擠掉。
  const name = Math.min(r.fs(r.large ? 16 : 14.5), r.big && !r.large ? (w - 10) / 3.3 : 99);
  const note = Math.min(r.fs(r.large ? 13 : 12), r.big ? name * 0.8 : 99);
  const icon = Math.min(r.sz(r.large ? 26 : 23), 40);
  const lines = r.big ? 2 : 1;
  const [nameH, noteH] = [name * 1.25 * lines, note * 1.3];
  const tall = icon + nameH + noteH + 6;
  const flat = Math.max(icon * 0.9, noteH) + nameH + 6;
  const side = Math.max(icon, nameH) + 20;
  const share = r.height / n;
  const look: RailLook = r.large ? "side" : share >= tall ? "tall" : "flat";
  const least = look === "side" ? side : look === "tall" ? tall : flat;
  // 區比較少的時候一格不要拉得太高，右邊的封面才不會變成一大片。
  const row = Math.floor(clamp(share, least, Math.max(least, r.large ? r.sz(104) : 96)));
  const total = row * n;

  const pane = Math.max(1, r.width - w);
  const pad = r.large ? 16 : 8;
  const gap = r.large ? 10 : 5;
  const roomy = row - (look === "flat" ? 8 : 12);
  const fit = Math.floor((pane - pad * 2 + gap) / (roomy * 1.2 + gap));
  const many = r.large ? clamp(fit, 4, 14) : (pane - pad * 2 - gap * 3) / 4 >= 44 ? 4 : 3;
  const cw = (pane - pad * 2 - gap * (many - 1)) / many;

  const cpad = r.large ? 16 : 10;
  const cgap = r.large ? 16 : 10;
  const inner = pane - cpad * 2;
  const cols = r.large ? clamp(Math.floor((inner + cgap) / (r.sz(r.big ? 180 : 124) + cgap)), 2, 7) : r.big ? 1 : 2;
  const cell = (inner - cgap * (cols - 1)) / cols;
  const size = r.fs(15);
  const names = Math.ceil(size * 1.25 * 2);
  const notes = Math.ceil(r.fs(13) * 1.35);
  const cover = Math.round((cell * 9) / 16);
  return {
    rail: { w, row, look, name, note, icon, lines, total, fits: total <= r.height + 1 },
    pane,
    view: r.height,
    over: { n: many, w: cw, h: Math.min(roomy, cw * 0.78), gap, pad, total },
    cell: { cols, w: cell, cover, name: names, size, note: notes, step: cover + 6 + names + notes + 14, gap: cgap, pad: cpad },
    head: Math.max(52, r.sz(r.big ? 46 : 52)),
  };
}

/** 一區往下滑時佔多高：章名＋每一排；沒有封面的那一區是一張寬卡。 */
export const wideCard = (s: Shape): number => Math.max(76, s.cell.note + s.cell.size * 1.3 + 36);
export const rowsIn = (tiles: readonly MenuTile[], cols: number): number => Math.ceil(tiles.length / cols);
/** 只有一格、又沒有圖的（繳作業）：畫成一張寬卡，不是一張文字封面。 */
export const isWide = (tiles: readonly MenuTile[]): boolean => !tiles.length || (tiles.length === 1 && tiles[0]!.kind === "link");
export function chapterHeight(s: Shape, tiles: readonly MenuTile[]): number {
  return s.head + 6 + (isWide(tiles) ? wideCard(s) + 14 : rowsIn(tiles, s.cell.cols) * s.cell.step) + 10;
}
export type Chapters = { tops: number[]; heights: number[]; /** 最後一區也要能捲到最上面：下面至少補這麼高。 */ rest: number };
export function chaptersOf(s: Shape, zones: readonly { tiles: readonly MenuTile[] }[]): Chapters {
  const heights = zones.map((z) => chapterHeight(s, z.tiles));
  let y = s.over.total;
  const tops = heights.map((h) => ((y += h), y - h));
  return { tops, heights, rest: Math.max(0, s.view - (heights.at(-1) ?? 0)) };
}
/** 資料更新多了幾格、手機轉個方向：捲到 y 的那一區、那一格，換到新的版面在哪裡。 */
export type Placed = { shape: Shape; tops: Chapters; keys: readonly string[] };
export function sameSpot(was: Placed, now: Placed, y: number): number {
  const i = was.tops.tops.findLastIndex((top) => top <= y + 1);
  if (i < 0) return was.shape.over.total === now.shape.over.total ? y : (y / was.shape.over.total) * now.shape.over.total;
  const j = now.keys.indexOf(was.keys[i]!);
  if (j < 0) return y;
  const deep = y - was.tops.tops[i]!;
  const same = was.shape.cell.step === now.shape.cell.step && was.shape.cell.cols === now.shape.cell.cols;
  return now.tops.tops[j]! + (same ? Math.min(deep, now.tops.heights[j]!) : (deep / was.tops.heights[i]!) * now.tops.heights[j]!);
}
/** 一區的最後這一段，標籤開始往下一區走。 */
const LEAN = 0.28;
const ease = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
/** 捲到 y 的時候，標籤在第幾區（可以在兩區中間）；還在第一個畫面是 null。 */
export function zoneAt(c: Chapters, y: number, view: number): number | null {
  if (!c.tops.length || y < c.tops[0]! - view * 0.45) return null;
  let i = 0;
  while (i + 1 < c.tops.length && y >= c.tops[i + 1]! - 1) i++;
  if (i + 1 >= c.tops.length) return i;
  const lean = Math.min(c.heights[i]! * LEAN, view * 0.4);
  const t = (y - (c.tops[i + 1]! - lean)) / lean;
  return i + (t > 0 ? ease(Math.min(1, t)) : 0);
}
/** 從第幾點畫到第幾點。平常前後各多畫一個畫面；正在自己捲過去（from 起點）時只畫路上看得到的，到了再補。 */
export const windowAt = (y: number, view: number, from: number | null): [lo: number, hi: number] => (from === null ? [y - view, y + view * 2] : [Math.min(from, y), Math.max(from, y) + view]);
/** 這一段裡面是哪幾排（第幾排開始、到第幾排，不含最後）。 */
export function rowsNear(top: number, step: number, rows: number, lo: number, hi: number): [from: number, to: number] {
  const from = clamp(Math.floor((lo - top) / step), 0, rows);
  return [from, clamp(Math.ceil((hi - top) / step), from, rows)];
}
/** 左邊放不下、要自己捲的時候：右邊捲到 y，左邊該捲到哪。第一個畫面兩邊一起走（才對得齊），之後讓目前那一區留在中間。 */
export function railAt(s: Shape, y: number, at: number | null): number {
  const most = Math.max(0, s.rail.total - s.view);
  if (y <= most) return Math.max(0, y);
  const mid = clamp(((at ?? 0) + 0.5) * s.rail.row - s.view / 2, 0, most);
  const first = s.over.total;
  if (y >= first) return mid;
  // 第一個畫面往上捲走的那一段：慢慢回到第一區。
  return most * (1 - (y - most) / Math.max(1, first - most));
}
/** 抽卡：光一格一格走。從 from 走到 to，至少走 least 步；每一步等多久（毫秒）越來越長。 */
export function lampSteps(zones: number, from: number, to: number, least = 14): number[] {
  const n = Math.max(1, zones);
  const steps = least + ((((to - from - least) % n) + n) % n);
  return Array.from({ length: steps }, (_, i) => Math.round(46 + 250 * ((i + 1) / steps) ** 3));
}
/** 按住偷看：手指（在視窗裡的高度）停在第幾列；兩列中間、外面都是 -1。 */
export const rowUnder = (y: number, x: number, boxes: readonly { x: number; y: number; w: number; h: number }[]): number => boxes.findIndex((b) => y >= b.y && y < b.y + b.h && x >= b.x && x < b.x + b.w);
