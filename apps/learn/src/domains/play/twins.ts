/**
 * 完整版和分段是同一支影片（杜杜龍 2026-12-31）：看哪一種，另一種的進度都跟著算。
 * 一段影片放在好幾門課時共用一個播放編號，所以每一門課裡的完整版、分段都找出來。
 */
import type { Catalog, Course, Lesson } from "../catalog/types.ts";

export type Twin = { l: Lesson; on: Course };
/** l 是完整版＝同一門課、同一支影片的每一個分段；l 是分段＝同一支影片的完整版。 */
export function twinsOf(cat: Catalog, l: Lesson): Twin[] {
  const media = l.media?.id;
  const out = new Map<string, Twin>();
  if (!media) return [];
  for (const same of cat.plays.get(l.play) ?? []) {
    const on = same.course;
    if (on.status !== "published") continue;
    const inFull = on.full.includes(same);
    if (!inFull && !on.full.length) continue;
    for (const x of inFull ? on.lessons : on.full) if (x.media?.id === media && x.play !== l.play && !out.has(x.play)) out.set(x.play, { l: x, on });
  }
  return [...out.values()];
}
