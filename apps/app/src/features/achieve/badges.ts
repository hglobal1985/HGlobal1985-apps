/** 成就頁的排法：同一種的排在一起、簡單的在前面；快拿到的挑三枚。 */
import { dayText, twStamp } from "@shared/time.ts";
import type { MyBadge } from "@shared/walk/badge.ts";

type Rule = Pick<MyBadge, "kind" | "goal" | "level">;
export const byLevel = <T extends Rule>(list: readonly T[]): T[] => [...list].sort((a, b) => a.kind.localeCompare(b.kind) || a.goal - b.goal || a.level - b.level);
/** 做了一半以上、還差最少的三枚；同一種條件只挑最近的那一枚。 */
export function closest(list: readonly MyBadge[], n = 3): MyBadge[] {
  const near = list.filter((b) => !b.at && b.goal > 1 && b.now * 2 >= b.goal).sort((a, b) => b.now / b.goal - a.now / a.goal);
  return near.filter((b, i) => near.findIndex((x) => x.kind === b.kind && x.target === b.target) === i).slice(0, n);
}
export const daySay = (at: string): string => dayText(twStamp(at).slice(0, 10));
