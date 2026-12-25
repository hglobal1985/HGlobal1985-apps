/** 時間的小工具：資料庫存 UTC 的 ISO 文字，「今天」一律是台灣的今天。 */
export const iso = (d: Date | number = Date.now()): string => new Date(d).toISOString();
/** 台灣的日期 YYYY-MM-DD。 */
export const twDay = (ms: number = Date.now()): string => new Date(ms + 8 * 3600_000).toISOString().slice(0, 10);
/** 台灣的時（0～23）。 */
export const twHour = (ms: number = Date.now()): number => new Date(ms + 8 * 3600_000).getUTCHours();
/** 台灣的星期（0＝星期日）。 */
export const twWeekday = (ms: number = Date.now()): number => new Date(ms + 8 * 3600_000).getUTCDay();
/** 日期加減幾天。 */
export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** 兩個日期差幾天（b - a）。 */
export const dayDiff = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
/** 這一天所在那一週的星期一（排行榜每週一重新計算）。 */
export function weekStart(day: string): string {
  const w = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDays(day, w === 0 ? -6 : 1 - w);
}
/** 秒數 → 1:02:03 或 12:05。 */
export function clock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}
/** 日期 → 2026年12月25日；沒有就空字串。 */
export function dayText(day: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(day ?? "");
  return m ? `${m[1]}年${Number(m[2])}月${Number(m[3])}日` : "";
}
/** 別人送來的日期：真的有這一天才收，不然 null。 */
export function realDay(v: unknown): string | null {
  const t = typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? Date.parse(`${v}T00:00:00Z`) : NaN;
  return Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== v ? null : (v as string);
}
