/**
 * 找課的版面全部用算的（純計算，測試看 tests/find-menu.test.ts）：左邊一格多高、右邊一排放幾張封面、每一區從哪裡開始。
 * 先算好的好處：左邊和右邊一定對齊、捲到哪一區不用量畫面、長清單只畫附近的也不會跳。
 */
import { HEAD_LABEL, HEADS } from "@shared/gate.ts";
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
export type RailLook = "tall" | "side";
export type Shape = {
  /** 左邊。look：tall 圖示在上、名稱在下；side 橫的一列（平板、電腦的視窗很矮時）。chip 圖示的底有多大。 */
  rail: { w: number; row: number; look: RailLook; name: number; chip: number; lines: number; total: number; /** 每一區一次放得下，不用捲。 */ fits: boolean };
  /** 右邊有多寬。 */
  pane: number;
  view: number;
  /** 第一個畫面：每一區一排封面。 */
  over: { n: number; w: number; h: number; gap: number; pad: number; total: number };
  /** 往下滑以後，每一區的格子。name＝名稱一行多高；down＝上下兩排隔多少；one＝這個名稱一行放得下。 */
  cell: { cols: number; w: number; cover: number; /** 寰宇明星的圓形大頭照多大。 */ face: number; name: number; size: number; note: number; gap: number; down: number; pad: number; one: (title: string) => boolean };
  /** 章名多高。 */
  head: number;
};
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** 還不知道有哪幾區之前，先照原本的八個名稱排（和 apps/app/stage/view/frame.ts 先畫的那一份一樣），讀到以後左邊才不會忽然變寬。 */
const GUESS: readonly string[] = HEADS.filter((k) => k !== "albums").map((k) => HEAD_LABEL[k]);
export function shapeOf(r: Room, titles: readonly string[]): Shape {
  const list = titles.length ? titles : GUESS;
  const n = list.length;
  // 左邊只有圖示和名稱，四個字剛好一行；後台改成很長的名稱、字又放很大時才排兩行。字最大到這裡：再大就會把右邊的封面擠掉。
  const longest = Math.max(...list.map(r.em));
  const lines = r.big && longest > 5.5 ? 2 : 1;
  const most = Math.min(r.fs(r.large ? 16 : 14.5), r.big && !r.large ? 26 : 99);
  const words = most * (lines > 1 ? Math.max(3.25, longest / 2 + 0.6) : longest);
  const face = Math.min(r.sz(r.large ? 34 : 30), 46);
  const share = r.height / n;
  const look: RailLook = r.large && share < face * 0.7 + most * 1.25 * lines + 10 ? "side" : "tall";
  const w = Math.round(look === "side" ? clamp(face + words + 38, 120, Math.max(120, r.width * 0.36)) : r.large ? clamp(words + 24, 104, Math.max(104, r.width * 0.3)) : clamp(words + 10, 72, Math.max(76, r.width * (r.big ? 0.265 : 0.235))));
  // 手機：四個字一定放得下一行，每一區的字才會一樣大。
  const name = r.large || lines > 1 ? most : Math.min(most, Math.floor((w - 6) / 2) / 2);
  const nameH = name * 1.25 * lines;
  const least = look === "side" ? Math.max(face, nameH) + 14 : 20 + nameH + 7;
  // 區比較少的時候一格不要拉得太高，右邊的封面才不會變成一大片。
  const row = Math.floor(clamp(share, least, Math.max(least, r.large ? r.sz(118) : 104)));
  const chip = look === "side" ? face : clamp(row - nameH - 10, 20, face);
  const total = row * n;

  const pane = Math.max(1, r.width - w);
  const pad = r.large ? 12 : 6;
  // 上下兩排的封面只隔這幾點，和左右一樣密。
  const gap = r.large ? 8 : 5;
  const tall = row - gap;
  const wide = (k: number): number => (pane - pad * 2 - gap * (k - 1)) / k;
  // 能放幾張就放幾張，但是一張要高到把那一排填滿：不可以上下空一大塊。
  let many = r.large ? 14 : 4;
  while (many > (r.large ? 4 : 3) && wide(many) * STAND < tall) many--;
  const cw = wide(many);

  const cpad = r.large ? 14 : 8;
  const cgap = r.large ? 14 : 8;
  const inner = pane - cpad * 2;
  const cols = r.large ? clamp(Math.floor((inner + cgap) / (r.sz(r.big ? 180 : 124) + cgap)), 2, 7) : r.big ? 1 : 2;
  const cell = (inner - cgap * (cols - 1)) / cols;
  const size = r.fs(15);
  return {
    rail: { w, row, look, name, chip, lines, total, fits: total <= r.height + 1 },
    pane,
    view: r.height,
    over: { n: many, w: cw, h: Math.min(tall, cw * STAND), gap, pad, total },
    cell: { cols, w: cell, cover: Math.round((cell * 9) / 16), face: Math.round(Math.min(cell * 0.8, r.sz(r.large ? 140 : 124))), name: Math.ceil(size * 1.25), size, note: Math.ceil(r.fs(13) * 1.35), gap: cgap, down: r.large ? 12 : 8, pad: cpad, one: (title) => r.em(title) * size <= cell - 4 },
    head: Math.max(52, r.sz(r.big ? 46 : 52)),
  };
}
/** 第一個畫面的封面最高到寬的幾倍（再高就裁掉太多）。 */
const STAND = 0.82;

/** 棋盤交錯：上下左右相鄰的兩格一定不同（0、1）。照排在第幾格算，換順序、平板多排幾張都不會亂。 */
export const checker = (row: number, col: number): number => (row + col) % 2;

/** 沒有封面的那一區是一張寬卡。 */
export const wideCard = (s: Shape): number => Math.max(76, s.cell.note + s.cell.size * 1.3 + 36);
export const isWide = (tiles: readonly MenuTile[]): boolean => !tiles.length;
/** 名稱下面有沒有小字：只有寰宇明星的傳統職業。數量、點閱、訂閱一律不寫，只放名稱（杜杜龍 2026-12-28：畫面要清爽）。 */
export const hasNote = (t: MenuTile): boolean => !!t.who?.jobs.length;
/** 安麗品牌的名稱固定兩行：第一行中文、第二行英文；希望工場、真食力照原樣（杜杜龍 2026-12-28）。不用分的是 null。 */
export const brandLines = (title: string): [string, string] | null => {
  const m = /希望工[場廠]|真食力/.test(title) ? null : /^([\u3400-\u9fff]+)\s*([A-Za-z].*)$/.exec(title.trim());
  return m ? [m[1]!, m[2]!] : null;
};
/** 這一格的名稱要分行的話是哪兩行：只有品牌（安麗品牌的格子、檔案下載的品牌分類）。 */
export const twoLines = (t: Pick<MenuTile, "kind" | "title" | "brand">): [string, string] | null => (t.kind === "brand" || t.brand ? brandLines(t.title) : null);
/** 名稱一行放得下。中心的名稱固定一行（放不下就改短、縮小）；分成中英兩行的品牌算兩行。 */
export const oneLine = (cell: Pick<Shape["cell"], "one">, t: MenuTile): boolean => t.kind === "center" || (!twoLines(t) && cell.one(t.title));
/** 中心名稱一行放不下就拿掉「中心」兩個字（杜杜龍 2026-12-28）。 */
export const centerName = (cell: Pick<Shape["cell"], "one">, title: string): string => (cell.one(title) ? title : title.replace("中心", "").trim() || title);
/** 封面和名稱隔幾點。 */
export const UNDER = 5;
/** 獎章比大頭照低一點點，下面多留這幾點才不會壓到名字。 */
export const HANG = 8;
/** 這一區的封面多高：人物是圓形的大頭照，比橫的封面高。 */
export const coverOf = (s: Shape, tiles: readonly MenuTile[]): number => (tiles[0]?.kind === "person" ? s.cell.face + HANG : s.cell.cover);
/** 這一區每一排從哪裡開始（最後一個是整塊多高）。一排裡的名稱都只有一行、都沒有小字，就不留那幾行的空位，上下才會緊密。 */
export function rowTops(s: Shape, tiles: readonly MenuTile[]): number[] {
  const { cols, name, note, down } = s.cell;
  const cover = coverOf(s, tiles);
  const tops = [0];
  for (let i = 0; i < tiles.length; i += cols) {
    const row = tiles.slice(i, i + cols);
    tops.push(tops.at(-1)! + cover + UNDER + name * (row.every((t) => oneLine(s.cell, t)) ? 1 : 2) + (row.some(hasNote) ? note : 0) + down);
  }
  return tops;
}
/** 章名下面空幾點才開始放封面。 */
export const FIRST = 6;
export type Chapters = { tops: number[]; heights: number[]; /** 每一區的每一排從哪裡開始（rowTops）。 */ rows: number[][]; /** 最後一區也要能捲到最上面：下面至少補這麼高。 */ rest: number };
export function chaptersOf(s: Shape, zones: readonly { tiles: readonly MenuTile[] }[]): Chapters {
  const rows = zones.map((z) => rowTops(s, z.tiles));
  // 一區往下滑時佔多高：章名＋每一排。
  const heights = zones.map((z, i) => s.head + FIRST + (isWide(z.tiles) ? wideCard(s) + 8 : rows[i]!.at(-1)!) + 4);
  let y = s.over.total;
  const tops = heights.map((h) => ((y += h), y - h));
  return { tops, heights, rows, rest: Math.max(0, s.view - (heights.at(-1) ?? 0)) };
}
/** 資料更新多了幾格、手機轉個方向：捲到 y 的那一區、那一格，換到新的版面在哪裡。 */
export type Placed = { shape: Shape; tops: Chapters; keys: readonly string[] };
export function sameSpot(was: Placed, now: Placed, y: number): number {
  const i = was.tops.tops.findLastIndex((top) => top <= y + 1);
  if (i < 0) return was.shape.over.total === now.shape.over.total ? y : (y / was.shape.over.total) * now.shape.over.total;
  const j = now.keys.indexOf(was.keys[i]!);
  if (j < 0) return y;
  const deep = y - was.tops.tops[i]!;
  const same = was.shape.cell.w === now.shape.cell.w && was.shape.cell.size === now.shape.cell.size && was.shape.cell.cols === now.shape.cell.cols;
  return now.tops.tops[j]! + (same ? Math.min(deep, now.tops.heights[j]!) : (deep / was.tops.heights[i]!) * now.tops.heights[j]!);
}
/** 0～1，同樣的字永遠一樣。 */
function dice(text: string): number {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0)!, 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 2 ** 32;
}
/** 第一個畫面的一排：從這一區全部的格子裡隨機挑 n 張，有真的封面的優先；沒有大頭照的人排最後面。自己的中心永遠第一個（杜杜龍 2026-12-28）。在手機上挑，不用多問伺服器；同一個種子挑到的一樣，資料更新時不會跳。創辦人永遠第一個（杜杜龍 2026-12-27）。 */
export function mixed(tiles: readonly MenuTile[], n: number, seed: number): MenuTile[] {
  const at = new Map(tiles.map((t) => [t, dice(`${seed}:${t.kind}:${t.id}`) + (t.who?.first || t.mine ? -2 : t.pic ? 0 : 1)]));
  return [...tiles].sort((a, b) => at.get(a)! - at.get(b)!).slice(0, n);
}
/** 中心的封面：從相簿的橫式照片任選三張輪流放（全部都輪太吃手機資源，杜杜龍 2026-12-28）。同一次瀏覽固定同三張。 */
export function threeOf(t: MenuTile, seed: number): MenuTile {
  if (!t.pics) return t;
  const pics = [...t.pics].sort((a, b) => dice(`${seed}:${a.src}`) - dice(`${seed}:${b.src}`)).slice(0, 3);
  return { ...t, pic: pics[0]!, pics };
}
/** 第一個畫面那一排可以放哪些：沒有大頭照的人不放（杜杜龍 2026-12-27）。 */
export const shelfOf = (tiles: readonly MenuTile[]): readonly MenuTile[] => (tiles.some((t) => t.who && !t.pic) ? tiles.filter((t) => !t.who || t.pic) : tiles);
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
/** 這一段裡面是哪幾排（第幾排開始、到第幾排，不含最後）。top＝第一排在第幾點；rows＝rowTops。 */
export function rowsNear(top: number, rows: readonly number[], lo: number, hi: number): [from: number, to: number] {
  const n = rows.length - 1;
  let from = 0;
  while (from < n && top + rows[from + 1]! <= lo) from++;
  let to = from;
  while (to < n && top + rows[to]! < hi) to++;
  return [from, to];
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
