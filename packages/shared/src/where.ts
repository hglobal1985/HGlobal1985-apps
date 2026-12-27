/**
 * 一門課算在哪裡（杜杜龍 2026-12-27）：有系列看系列；沒有系列、但主辦單位裡有名冊上的中心，就自動算「教育中心・○○中心」。
 * 只是「怎麼歸類」，不改資料、不建系列，也不管誰看得到（那個只有 catalog/access.ts 一個判斷）。全站都用這一支，不要另外寫。
 */
import { centerTitle } from "./walk/center.ts";

/** 沒有選系列的卡放這裡；畫面上不直接寫這三個字，用下面的 belongText。 */
export const UNSORTED = "未分類";
/** 會員中心把安麗公司也登記成一個單位，但它不是教育中心。 */
export const AMWAY = "安麗公司";
/** 找課「哪裡辦的」裡面，代表總部、代表全部教育中心的兩個值；其他的值是單位編號。 */
export const HQ_UNIT = "hq";
export const ALL_CENTERS = "centers";

/** 指導單位寫的總部。 */
export const HQ_GUIDANCE = "寰宇總部";

export type HostName = { unit: string | null; name: string };
/** 主辦單位裡真的是教育中心的（名冊上有的、不是總部、不是安麗公司）。 */
export const centersIn = <T extends HostName>(hosts: readonly T[]): T[] => hosts.filter((h) => h.unit && h.unit !== HQ_UNIT && h.name !== AMWAY);
/** 總部辦的：主辦單位是總部；或主辦單位空白、指導單位寫寰宇總部（銅章會議都是這樣填的）。 */
export const byHq = (hosts: readonly HostName[], guidance: string): boolean => hosts.some((h) => h.unit === HQ_UNIT) || (!hosts.length && guidance === HQ_GUIDANCE);
/** 「教育中心・民權中心」；兩個中心一起辦的都寫，三個以上寫「等 3 個中心」。不是中心辦的＝空白。 */
export function centerBelong(hosts: readonly HostName[]): string {
  const names = [...new Set(centersIn(hosts).map((h) => centerTitle(h.name)))];
  if (!names.length) return "";
  return `教育中心・${names.length > 2 ? `${names[0]}等 ${names.length} 個中心` : names.join("、")}`;
}
