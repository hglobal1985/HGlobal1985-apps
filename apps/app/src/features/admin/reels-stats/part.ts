/** 短影音成效各塊共用的小東西。 */
import { STAT_WHO, type StatDays, type StatWho } from "@shared/reel-stats.ts";

export const REELS_STATS = "/admin/reels-stats";
export type Who = StatWho | "all";
/** 上面選的條件 → 網址後面那一段。 */
export const askOf = (days: StatDays, who: Who, self: boolean): string => `?days=${days}${who === "all" ? "" : `&who=${who}`}${self ? "&self=1" : ""}`;
export const spanText = (days: StatDays): string => (days ? `最近 ${days} 天` : "到現在");
/** 句子裡怎麼稱呼這種人。 */
export const whoText = (who: Who): string => (who === "all" ? "大家" : (STAT_WHO.find((w) => w.key === who)?.label ?? ""));
/** 滑到幾次以上才下結論。 */
export const ENOUGH = 20;
