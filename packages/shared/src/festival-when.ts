/** 節日佈景的日子：把後台的設定算成真正的日期（台灣時間的半夜十二點換）。只有伺服器和後台那一頁用。 */
import type { Festival, When } from "./festival-set.ts";
import type { Run } from "./festival.ts";
import { lunarDay } from "./lunar.ts";
import { addDays, twDay } from "./time.ts";

const DAY = 86_400_000;
const two = (n: number): string => String(n).padStart(2, "0");
const start = (day: string): number => Date.parse(`${day}T00:00:00+08:00`);
/** 某年的「月-日」；沒有 2 月 29 日的那年算 28 日。 */
const dayOf = (year: number, md: string): string => (md === "02-29" && new Date(Date.UTC(year, 1, 29)).getUTCMonth() !== 1 ? `${year}-02-28` : `${year}-${md}`);
/** 某年某月的第幾個星期幾；nth 5＝最後一個。 */
export function nthDay(year: number, month: number, nth: number, week: number): string {
  const first = `${year}-${two(month)}-01`;
  const one = addDays(first, (week - new Date(`${first}T00:00:00Z`).getUTCDay() + 7) % 7);
  const day = addDays(one, (nth - 1) * 7);
  return day.slice(0, 7) === first.slice(0, 7) ? day : addDays(day, -7);
}
/** 這一年的那一檔，從哪一天到哪一天（都含）；那一年沒有就 null。 */
export function spanOf(w: When, year: number): readonly [string, string] | null {
  if (w.how === "once") return w.from.startsWith(`${year}-`) ? [w.from, w.to] : null;
  // 跨年的（12/20～1/5）：從這一年開始，到下一年。
  if (w.how === "solar") return [dayOf(year, w.from), dayOf(w.to < w.from ? year + 1 : year, w.to)];
  const day = w.how === "lunar" ? lunarDay(year, w.month, w.day) : nthDay(year, w.month, w.nth, w.week);
  return day ? [addDays(day, -w.before), addDays(day, w.after)] : null;
}
/** 還沒結束的、days 天以內會開始的每一檔，照開始的時間排。 */
export function runsOf(list: readonly Festival[], now: number, days = 120): Run[] {
  const year = Number(twDay(now).slice(0, 4));
  const runs: Run[] = [];
  for (const f of list) {
    if (!f.on) continue;
    // 只有一次的可能去年就開始了；農曆的十二月已經是下一年。
    for (let y = year - 2; y <= year + 1; y++) {
      const span = spanOf(f.when, y);
      if (!span) continue;
      const [from, to] = [start(span[0]), start(span[1]) + DAY];
      if (to > now && from < now + days * DAY) runs.push({ key: `${f.id}|${span[0]}|${f.skin}`, skin: f.skin, title: f.title, from, to });
    }
  }
  return runs.sort((a, b) => a.from - b.from);
}
/** 後台看的：接下來這一檔是哪一天到哪一天（正在進行的也算）。 */
export function nextSpan(w: When, now: number): readonly [string, string] | null {
  const today = twDay(now);
  const year = Number(today.slice(0, 4));
  if (w.how === "once") return w.to >= today ? [w.from, w.to] : null;
  for (let y = year - 2; y <= year + 2; y++) {
    const span = spanOf(w, y);
    if (span && span[1] >= today) return span;
  }
  return null;
}
