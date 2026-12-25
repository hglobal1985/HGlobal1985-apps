/** 全站統計各塊共用的小東西。 */
import type { Period } from "@shared/stats.ts";
import { dayText } from "@shared/time.ts";

export const statsAt = (days: Period, self: boolean): string => `/admin/stats?days=${days}${self ? "&self=1" : ""}`;
export const OWN_AT = "/admin/stats/own";
/** 「12/19 到 12/25」；同一天只寫一次（附星期）。 */
export const spanText = (from: string, to: string, today: string): string => (from !== to ? `${short(from)} 到 ${short(to)}` : from === today ? "今天到現在" : dayText(from));
const short = (day: string): string => `${Number(day.slice(5, 7))}/${Number(day.slice(8))}`;
let names: Intl.DisplayNames | null | undefined;
/** 國家代碼 → 中文名字；手機系統沒有這份名單時寫代碼。 */
export function countryText(code: string): string {
  if (names === undefined) {
    try {
      names = new Intl.DisplayNames(["zh-Hant-TW"], { type: "region" });
    } catch {
      names = null;
    }
  }
  try {
    return names?.of(code) ?? code;
  } catch {
    return code;
  }
}
