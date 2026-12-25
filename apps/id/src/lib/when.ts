/** 給人看的時間：台灣時間。 */
export const taiwanDate = (iso: string | null): string | null => (iso ? new Date(Date.parse(iso) + 8 * 3_600_000).toISOString().slice(0, 10).replaceAll("-", "/") : null);
export const taiwanTime = (iso: string | null): string | null => (iso ? new Date(Date.parse(iso) + 8 * 3_600_000).toISOString().slice(0, 16).replaceAll("-", "/").replace("T", " ") : null);
/** 舊接法的時間寫法：2026-12-25T10:00:00.123+08:00（含毫秒，和舊的一模一樣）。給文字或日期都可以。 */
export const taipeiIso = (at: string | Date): string => new Date((typeof at === "string" ? Date.parse(at) : at.getTime()) + 8 * 3_600_000).toISOString().replace("Z", "+08:00");
