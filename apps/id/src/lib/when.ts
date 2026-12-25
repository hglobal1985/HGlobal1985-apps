/** 給人看的時間：台灣時間。 */
export const taiwanDate = (iso: string | null): string | null => (iso ? new Date(Date.parse(iso) + 8 * 3_600_000).toISOString().slice(0, 10).replaceAll("-", "/") : null);
export const taiwanTime = (iso: string | null): string | null => (iso ? new Date(Date.parse(iso) + 8 * 3_600_000).toISOString().slice(0, 16).replaceAll("-", "/").replace("T", " ") : null);
