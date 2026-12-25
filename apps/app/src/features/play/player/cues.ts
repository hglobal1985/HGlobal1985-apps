/** 字幕：現在這一秒是第幾句（純計算，測試看 tests/lap.test.ts）。 */
import type { Cue } from "@shared/watch/course.ts";

/** 沒有字的空檔：上一句最多多留一秒半，不會一閃一閃；再久就收起來。 */
const LINGER = 1.5;
export function cueAt(cues: readonly Cue[], sec: number): number {
  let [lo, hi] = [0, cues.length - 1];
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid]!.s <= sec) lo = mid + 1;
    else hi = mid - 1;
  }
  const x = cues[hi];
  return x && sec <= x.e + LINGER ? hi : -1;
}
