/** 放大的時間尺：一次看多長、刻度畫在哪裡（純計算，測試看 tests/zoom-line.test.ts）。 */
import { clock } from "@shared/time.ts";

/** 一整條代表幾秒；越小放得越大。 */
export const ZOOMS = [
  { sec: 600, label: "10 分鐘" },
  { sec: 60, label: "1 分鐘" },
  { sec: 10, label: "10 秒" },
] as const;
/** 一條上大約五格，要剛好是好讀的數字。 */
const STEPS = [2, 5, 15, 30, 60, 120, 300, 600];

/** 只留到 0.1 秒：再細，YouTube 也停不準。 */
export const tenth = (sec: number): number => Math.round(sec * 10) / 10;
/** 12:05.3；整秒的不寫小數。 */
export function fineClock(sec: number): string {
  const s = tenth(sec);
  const d = Math.round((s - Math.floor(s)) * 10);
  return `${clock(s)}${d ? `.${d}` : ""}`;
}
/** 中間是 mid、一整條是 wide 秒的時候，看得到的刻度。at＝在條上的位置（0～1）。影片以外的不畫。 */
export function ticksOf(mid: number, wide: number, long: number): { sec: number; at: number }[] {
  const step = STEPS.find((s) => wide / s <= 6) ?? STEPS[STEPS.length - 1]!;
  const from = mid - wide / 2;
  const out: { sec: number; at: number }[] = [];
  for (let s = Math.max(0, Math.ceil(from / step) * step); s <= Math.min(from + wide, long || Infinity); s += step) out.push({ sec: s, at: (s - from) / wide });
  return out;
}
