/** 日期的計算（純計算，測試看 tests/date.test.ts）。日期一律用 "YYYY-MM-DD" 文字。 */
const two = (n: number) => String(n).padStart(2, "0");
export const ymd = (y: number, m: number, d: number): string => `${y}-${two(m)}-${two(d)}`;
/** 台灣的今天。 */
export const today = (now = Date.now()): string => new Date(now + 8 * 3600_000).toISOString().slice(0, 10);
export const parts = (s: string): [number, number, number] => {
  const [y, m, d] = s.split("-").map(Number);
  return [y || 2000, m || 1, d || 1];
};
export const daysIn = (y: number, m: number): number => new Date(Date.UTC(y, m, 0)).getUTCDate();
/** 這個月的格子：前面空幾格（星期日開頭）＋每一天。 */
export function monthCells(y: number, m: number): (string | null)[] {
  const lead = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  return [...Array<null>(lead).fill(null), ...Array.from({ length: daysIn(y, m) }, (_, i) => ymd(y, m, i + 1))];
}
export function addMonths(y: number, m: number, by: number): [number, number] {
  const n = y * 12 + (m - 1) + by;
  return [Math.floor(n / 12), (n % 12) + 1];
}
const WEEK = "日一二三四五六";
/** 2026-12-25 → 2026/12/25（五）。 */
export function dateLabel(s: string): string {
  const [y, m, d] = parts(s);
  return `${y}/${two(m)}/${two(d)}（${WEEK[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}）`;
}
