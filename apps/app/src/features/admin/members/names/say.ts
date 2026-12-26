/** 認名字：哪幾個有建議、誰這樣填（純計算）。 */
import type { NameAsk } from "@shared/id-api.ts";

export const suggested = (list: readonly NameAsk[]): { norm: string; to: string }[] => list.flatMap((x) => (x.suggest ? [{ norm: x.norm, to: x.suggest.id }] : []));
/** 「上手白金、上手鑽石・王範例、林示範等 7 位這樣填」。 */
export function usedBy(x: Pick<NameAsk, "n" | "kinds" | "by">): string {
  const who = x.by.slice(0, 2).join("、");
  return `${x.kinds.join("、")}・${x.n > 2 ? `${who}等 ${x.n} 位` : who}這樣填`;
}
