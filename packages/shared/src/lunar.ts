/**
 * 農曆 → 國曆：節日佈景的春節、端午、中秋用。只有伺服器和後台那一頁會用到，不放進會員的第一包。
 * 每年一個數：最後一碼＝閏幾月（0＝沒有閏月），中間十二個位元＝正月到十二月是不是大月（30 天），最前面那一位＝閏月是不是大月。
 * 2026-12-27 用新月的天文公式逐月核對過（瀏覽器內建的農曆在 2027、2030 年的春節會差一天，不可以拿來用）。
 */
import { addDays } from "./time.ts";

const FROM = 2024;
/** 2024 年的大年初一。 */
const FIRST = "2024-02-10";
const YEARS = "04b60 0a6e6 0a4e0 0d260 0ea65 0d530 05aa0 076a3 096d0 04afb 04ad0 0a4d0 1d0b6 0d250 0d520 0dd45 0b5a0 056d0 055b2 049b0 0a577 0a4b0 0aa50 1b255 06d20 0ada0 14b63 09370 049f8 04970 064b0 168a6 0ea50 06b20 1a6c4 0aae0 092e0".split(" ").map((x) => parseInt(x, 16));
export const LUNAR_YEARS = [FROM, FROM + YEARS.length - 1] as const;

const long = (y: number, m: number): number => (y & (0x10000 >> m) ? 30 : 29);
const leapDays = (y: number): number => (y & 15 ? (y & 0x10000 ? 30 : 29) : 0);

/** 農曆某年某月某日是國曆哪一天（閏月不算，節日都在原本的那個月）；那個月沒有三十就算最後一天（除夕寫十二月三十）。表以外的年份回 null。 */
export function lunarDay(year: number, month: number, day: number): string | null {
  const now = YEARS[year - FROM];
  if (now === undefined) return null;
  let n = 0;
  for (const y of YEARS.slice(0, year - FROM)) for (let m = 1; m <= 12; m++) n += long(y, m) + (m === (y & 15) ? leapDays(y) : 0);
  for (let m = 1; m < month; m++) n += long(now, m) + (m === (now & 15) ? leapDays(now) : 0);
  return addDays(FIRST, n + Math.min(day, long(now, month)) - 1);
}
