/** 切頭尾的算法（純計算，測試在 tests/trims.test.ts）：切在哪裡、哪幾句留下來、一次看幾分鐘的字。 */
import { clock } from "@shared/time.ts";
import { TRIM_LOOK, type TrimSay, type TrimSide } from "@shared/trims.ts";

export type Cut = { from: number; to: number };
export const WORD: Record<TrimSide, string> = { start: "開頭", end: "結尾" };
/** 這一邊切在哪裡；null＝不切。 */
export const cutOf = (side: TrimSide, x: Cut, long: number): number | null => (side === "start" ? (x.from > 0 ? x.from : null) : x.to < long ? x.to : null);
export const setCut = (side: TrimSide, x: Cut, at: number | null, long: number): Cut => (side === "start" ? { ...x, from: at === null ? 0 : Math.min(Math.max(0, at), x.to - 1) } : { ...x, to: at === null ? long : Math.max(Math.min(long, at), x.from + 1) });
/** 點一句來切：和 AI 一樣往外多留幾秒。 */
export const cutAtSay = (side: TrimSide, s: Pick<TrimSay, "from" | "to">, pad: number): number => (side === "start" ? Math.max(0, Math.floor(s.from - pad)) : Math.ceil(s.to + pad));
/** 這一句會不會留下來。 */
export const stays = (side: TrimSide, s: Pick<TrimSay, "from" | "to">, at: number | null): boolean => at === null || (side === "start" ? s.to > at : s.from < at);
/** 切點那條線畫在第幾句前面；切點後面都沒有人講話（散場以後很安靜）就畫在最後一句下面，不可以不見。 */
export function lineAt(side: TrimSide, says: readonly Pick<TrimSay, "from" | "to">[], at: number): number {
  const i = says.findIndex((s) => stays(side, s, at) === (side === "start"));
  return i < 0 ? says.length : i;
}
export const cutText = (side: TrimSide, at: number | null): string => (at === null ? `${WORD[side]}不切` : side === "start" ? `從 ${clock(at)} 開始` : `到 ${clock(at)} 結束`);

/** 一次看幾分鐘的字：切點前面、後面各三分鐘左右；按「再往前」「再往後」一次多三分鐘，最多十五分鐘。 */
const STEP = 180;
export type Win = [from: number, to: number];
export function winAt(at: number, long: number): Win {
  const from = Math.max(0, Math.floor(at / 60) * 60 - STEP);
  return [from, Math.min(long, from + STEP * 2 + 60)];
}
export function moreWin([from, to]: Win, way: "before" | "after", long: number): Win {
  if (way === "before") {
    const a = Math.max(0, from - STEP);
    return [a, Math.min(to, a + TRIM_LOOK)];
  }
  const b = Math.min(long, to + STEP);
  return [Math.max(from, b - TRIM_LOOK), b];
}
