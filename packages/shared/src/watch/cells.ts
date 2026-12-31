/**
 * 學習時數的 100 格（docs/pending-decisions.md 確認 11）。
 * 每支影片或聲音（開始到結束那一段）切成 100 格，真的一秒一秒播過去的那一格才打勾，拉著跳過去的不算。
 * 打勾的格數 × 這一段多長＝學習時數；同一格只算一次，重看不會再加；用倍速看完一樣算看完。
 * 存成 25 個十六進位字，第一個字是第 0～3 格。
 */
export const CELLS = 100;
const HEX = CELLS / 4;
export const NO_CELLS = "0".repeat(HEX);

export function readCells(s: string): boolean[] {
  const v = /^[0-9a-f]{25}$/.test(s) ? s : NO_CELLS;
  return Array.from({ length: CELLS }, (_, i) => ((parseInt(v[i >> 2]!, 16) >> (3 - (i & 3))) & 1) === 1);
}
export function writeCells(on: readonly boolean[]): string {
  let out = "";
  for (let i = 0; i < CELLS; i += 4) out += ((on[i] ? 8 : 0) | (on[i + 1] ? 4 : 0) | (on[i + 2] ? 2 : 0) | (on[i + 3] ? 1 : 0)).toString(16);
  return out;
}
export const countCells = (s: string): number => readCells(s).filter(Boolean).length;
/** 前 n 格都打勾：搬舊資料用（以前只記「看到幾成」）。 */
export const firstCells = (n: number): string => writeCells(Array.from({ length: CELLS }, (_, i) => i < n));
/** 原本的加上新送來的，最多多打勾 room 格（伺服器核對：格數不可能比經過的時間多）。 */
export function addCells(had: string, sent: string, room = CELLS): string {
  const a = readCells(had);
  readCells(sent).forEach((on, i) => {
    if (on && !a[i] && room-- > 0) a[i] = true;
  });
  return writeCells(a);
}

/** 一段影片：從原始影片的第幾秒開始、多長、看過哪幾格。 */
export type Span = { start: number; long: number; cells: string };
/**
 * 同一支影片的兩段（完整版和分段）：from 看過的，換算成 to 的哪幾格也算看過。
 * 看 to 每一格的正中間落在 from 的哪一格，那一格有打勾就算。
 */
export function shareCells(from: Span, to: Pick<Span, "start" | "long">): string {
  const seen = readCells(from.cells);
  return writeCells(Array.from({ length: CELLS }, (_, i) => from.long > 0 && to.long > 0 && (seen[Math.floor(((to.start + ((i + 0.5) * to.long) / CELLS - from.start) / from.long) * CELLS)] ?? false)));
}

/** 一格播過一半就打勾：看到一半離開、下次從那裡接著看，才不會兩次都不算。 */
const ENOUGH = 0.5;
/** 邊播邊算打勾了哪幾格。秒數都是「這一段裡的第幾秒」。 */
export class Walk {
  readonly long: number;
  private readonly on: boolean[];
  private readonly got = new Float64Array(CELLS);
  constructor(long: number, had = NO_CELLS) {
    this.long = long;
    this.on = readCells(had);
  }
  /** 從第 a 秒一路播到第 b 秒（中間沒有跳過）。回傳有沒有新打勾的。 */
  play(a: number, b: number): boolean {
    const cell = this.long / CELLS;
    const [from, to] = [Math.max(0, a), Math.min(this.long, b)];
    if (!(cell > 0) || !(to > from)) return false;
    let more = false;
    for (let i = Math.floor(from / cell); i < CELLS && i * cell < to; i++) {
      this.got[i]! += Math.min(to, (i + 1) * cell) - Math.max(from, i * cell);
      if (this.on[i] || this.got[i]! < cell * ENOUGH) continue;
      this.on[i] = more = true;
    }
    return more;
  }
  get cells(): string {
    return writeCells(this.on);
  }
  /** 看過幾格（0～100）。 */
  get pct(): number {
    return this.on.filter(Boolean).length;
  }
}
