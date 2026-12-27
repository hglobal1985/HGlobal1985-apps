/**
 * 按「上一頁」回到短影音時接著看：同一批、同一支、同一秒（四小時內、同一個人）。
 * 瀏覽器有把整頁留著就用不到；沒留著（iPhone 常常這樣）才拿這一份。只存在這個分頁，關掉就沒了。
 */
import { REEL_TABS, type ReelEntry, type ReelTab } from "../../../../packages/shared/src/stage.ts";

export type Spot = { who: string; at: number; tab: ReelTab; cursor: string | null; loops?: number; items: ReelEntry[]; i: number; sec: number };
export const SPOT_KEY = "hg:reels:spot";
/** 離開多久，回來就整串重新推薦。 */
export const STALE_MS = 4 * 3600_000;
/** 只留附近幾支：前面三支、後面十支。 */
export function near(s: Spot): Spot {
  const from = Math.max(0, s.i - 3);
  return { ...s, items: s.items.slice(from, s.i + 11), i: s.i - from };
}
/** 還能用嗎：同一個人、四小時內、那一支真的在裡面。 */
export function usable(s: Spot | null, who: string, now: number): boolean {
  return !!s && REEL_TABS.includes(s.tab) && s.who === who && now - s.at < STALE_MS && now >= s.at && Array.isArray(s.items) && !!s.items[s.i];
}
export function keep(s: Spot): void {
  try {
    sessionStorage.setItem(SPOT_KEY, JSON.stringify(near(s)));
  } catch {
    /* 存不下就算了：回來從新的開始 */
  }
}
/** 只有「按上一頁回來」或「手機把這個分頁收掉又打開」才接著看；自己重新整理的要給新的。 */
export function take(who: string): Spot | null {
  try {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (nav?.type !== "back_forward" && !(document as { wasDiscarded?: boolean }).wasDiscarded) return null;
    const s = JSON.parse(sessionStorage.getItem(SPOT_KEY) ?? "null") as Spot | null;
    return usable(s, who, Date.now()) ? s : null;
  } catch {
    return null;
  }
}
