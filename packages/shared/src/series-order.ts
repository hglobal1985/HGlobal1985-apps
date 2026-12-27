/**
 * 選系列的時候怎麼排（杜杜龍 2026-12-27）：目前選的在最上面 → 常用的 → 其他的（課多的在前）→ 還沒有課的在最下面。
 * 常用＝半年內放過新課的，課多的在前，最多八個；不夠八個就用課多的補滿。「未分類」不列：不選就是了。
 */
import type { StudioOptions } from "./studio-api.ts";
import { dayDiff } from "./time.ts";
import { UNSORTED } from "./where.ts";

export type SeriesPick = StudioOptions["series"][number];
export const OFTEN_DAYS = 180;
export const OFTEN_MAX = 8;
export function seriesInOrder(all: readonly SeriesPick[], now: string | null, today: string): { s: SeriesPick; group: string }[] {
  const list = all.filter((s) => s.name !== UNSORTED);
  const mine = list.filter((s) => s.id === now);
  const used = list.filter((s) => s.id !== now && s.count);
  const lately = (s: SeriesPick) => !!s.last && dayDiff(s.last, today) <= OFTEN_DAYS;
  const ranked = [...used].sort((a, b) => Number(lately(b)) - Number(lately(a)) || b.count - a.count || (b.last ?? "").localeCompare(a.last ?? "") || a.name.localeCompare(b.name, "zh-Hant"));
  const often = ranked.slice(0, OFTEN_MAX);
  const rest = ranked.slice(OFTEN_MAX).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "zh-Hant"));
  const put = (group: string, xs: readonly SeriesPick[]) => xs.map((s) => ({ s, group }));
  return [...put("目前選的", mine), ...put("常用的", often), ...put("其他的", rest), ...put("還沒有課的", list.filter((s) => s.id !== now && !s.count))];
}
