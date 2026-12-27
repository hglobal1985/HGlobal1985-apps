/** 耶誕的聲音：小鐘琴（主音加兩個金屬聲的泛音）和雪橇鈴（很高、很短的一小串）。 */
import type { SoundNote, SoundSet } from "../../../kit/src/skin/types.ts";

const bell = (from: number, at = 0, gain = 0.05, len = 0.5): SoundNote[] => [
  { from, at, len, gain },
  { from: from * 2.76, at, len: len * 0.4, gain: gain * 0.28 },
  { from: from * 5.4, at, len: len * 0.16, gain: gain * 0.12 },
];
/** 沙、沙：幾個不成調的高音疊在一起，聽起來就是一串小鈴鐺。 */
const jingle = (at = 0, gain = 0.012): SoundNote[] => [3950, 5280, 6710].map((from) => ({ from, at, len: 0.07, gain }));
const C = 1046.5;
const step = (n: number): number => C * 2 ** (n / 12);

/** 一直按就會奏出來的「耶誕鈴聲」：從 C 算起的半音。 */
const SONG = "4 4 4 4 4 4 4 7 0 2 4 5 5 5 5 5 4 4 4 4 2 2 4 2 7 4 4 4 4 4 4 4 7 0 2 4 5 5 5 5 5 4 4 4 7 7 5 2 0";
export const TUNE = SONG.split(" ").map((n) => step(Number(n)));

export const SOUND: SoundSet = {
  tap: bell(TUNE[0]!, 0, 0.045, 0.34),
  open: [...bell(step(0), 0, 0.035, 0.3), ...bell(step(4), 0.06, 0.035, 0.3), ...bell(step(7), 0.12, 0.04, 0.4), ...jingle(0.12)],
  close: [...bell(step(7), 0, 0.03, 0.26), ...bell(step(0), 0.07, 0.03, 0.34)],
  like: [...jingle(0, 0.018), ...bell(step(7), 0.02, 0.06), ...jingle(0.12, 0.018), ...bell(step(12), 0.13, 0.06, 0.6)],
  // 「耶誕鈴聲」的第一句。
  done: [4, 4, 4, 4, 4, 4, 4, 7, 0, 2, 4].flatMap((n, i) => {
    const at = [0, 0.13, 0.26, 0.52, 0.65, 0.78, 1.04, 1.17, 1.3, 1.48, 1.56][i]!;
    return [...bell(step(n), at, 0.06, i === 10 ? 1 : 0.4), ...(i % 3 ? [] : jingle(at, 0.014))];
  }),
  error: [{ from: 330, to: 300, len: 0.09, type: "triangle", gain: 0.07 }, { from: 262, to: 235, at: 0.12, len: 0.16, type: "triangle", gain: 0.07 }],
};
/** 小鎮裡的玩意：雪橇、汽笛、雪球。 */
export const SLEIGH_BELLS: SoundNote[] = [0, 0.14, 0.28, 0.42, 0.56, 0.7].flatMap((at, i) => [...jingle(at, 0.02), ...bell(step([7, 4, 7, 4, 7, 12][i]!), at, 0.03, 0.3)]);
export const WHISTLE: SoundNote[] = [0, 0.36].flatMap((at) => [523, 622, 784].map((from) => ({ from: from * 0.97, to: from, at, len: at ? 0.55 : 0.28, type: "triangle" as const, gain: 0.03 })));
export const SNOWBALL: SoundNote[] = [{ from: 300, to: 900, len: 0.12, gain: 0.05 }, ...bell(step(12), 0.12, 0.04, 0.4), ...bell(step(16), 0.2, 0.04, 0.5)];
