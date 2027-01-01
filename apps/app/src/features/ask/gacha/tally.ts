/**
 * 扭蛋連點排行榜的計數（杜杜龍 2027-01-01）：點到蛋就先在畫面上加一，手停下來、或點了一陣子再一次報給伺服器，不會點一下傳一次。
 * 沒報成功的留著，下一次一起報；算不算數由伺服器決定（apps/learn 的 domains/ask/tap-board.ts）。
 */
import { api, peek, put } from "@kit/data";
import { createStore } from "@kit/store";
import { TAP_MOST, type TapBoard, type TapMe } from "@shared/tap-board.ts";

export const TAP_BOARD = "/tap-board";
/** 點了、還沒報上去的有幾下。 */
export const tally = createStore(0);
const REST = 1200;
const LONG = 8000;
let best = 0;
let since = 0;
let wait: ReturnType<typeof setTimeout> | undefined;
let busy = false;

/** 點到一下；combo＝現在連續第幾下。 */
export function countTap(combo: number, now = Date.now()): void {
  best = Math.max(best, combo);
  since ||= now;
  tally.set((n) => n + 1);
  clearTimeout(wait);
  wait = setTimeout(() => void sendTaps(), now - since > LONG ? 0 : REST);
}
export async function sendTaps(): Promise<void> {
  clearTimeout(wait);
  const n = Math.min(TAP_MOST, tally.get());
  if (!n || busy) return;
  busy = true;
  const most = best;
  since = 0;
  try {
    const me = await api<TapMe>("POST", TAP_BOARD, { n, best: most });
    best = best > most ? best : 0;
    const had = peek<TapBoard>(TAP_BOARD);
    if (had) put(TAP_BOARD, { ...had, me });
    tally.set((x) => x - n);
  } catch {
    // 斷線：留著下一次一起報，不用打斷他玩。
  } finally {
    busy = false;
  }
}
