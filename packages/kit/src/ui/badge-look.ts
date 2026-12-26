/**
 * 我挑的獎章樣式：只換我自己看到的圖，看誰都是這一套（杜杜龍 2026-12-09）。
 * 伺服器給的一律是預設那一套，畫的時候才換；沒挑的人什麼都不用多下載。
 */
import type { Badge } from "../../../shared/src/member.ts";
import { createStore, kv } from "../store/index.ts";

const KEY = "hg:badge-look";
/** badges＝獎銜代碼 → 那一張圖。 */
type Look = { id: string; badges: Record<string, Badge> };
const kept = (): Look | null => {
  try {
    return JSON.parse(kv.get(KEY) ?? "null") as Look | null;
  } catch {
    return null;
  }
};
/** 記在手機裡：下次一打開就是他那一套，不會先閃一下預設的。 */
export const badgeLook = createStore<Look | null>(kept());
export function setBadgeLook(look: Look | null): void {
  badgeLook.set(look);
  if (look) kv.set(KEY, JSON.stringify(look));
  else kv.del(KEY);
}
/** 「…/badges/2016/Ruby.png?v=3」→ Ruby */
const rankIn = (url: string): string => /\/badges\/[^/]+\/([^/.]+)\.png/.exec(url)?.[1] ?? "";
export const useBadge = (badge: Badge | null | undefined): Badge | null => {
  const look = badgeLook.use();
  return badge ? (look?.badges[rankIn(badge.url)] ?? badge) : null;
};
