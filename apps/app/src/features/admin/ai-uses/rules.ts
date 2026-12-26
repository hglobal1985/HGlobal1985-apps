/** 每一級獎銜可以用幾次：沒有另外填的，跟低一級的一樣（和伺服器的 ruleAt 同一個意思）。 */
import type { AiUseRule } from "@shared/ai.ts";

/** 由低到高。 */
export type Ranks = readonly { code: string; name: string }[];

/** 有沒有自己填（不是跟低一級走）。最低那一級永遠是自己的。 */
export const isOwn = (r: AiUseRule, ranks: Ranks, i: number): boolean => i === 0 || r.ranks[ranks[i]!.code] !== undefined;
export function numAt(r: AiUseRule, ranks: Ranks, i: number): number {
  for (let k = i; k >= 0; k--) {
    const code = ranks[k]?.code;
    const n = code === undefined ? undefined : r.ranks[code];
    if (n !== undefined) return n;
  }
  return r.ranks["*"] ?? 0;
}
/** 改一級：往上沒有另外填的會跟著變；改成和低一級一樣，就當成沒有另外填。 */
export function setAt(r: AiUseRule, ranks: Ranks, i: number, n: number): AiUseRule {
  const next = { ...r.ranks };
  const code = ranks[i]?.code;
  if (i <= 0 || !code) {
    if (code) delete next[code];
    next["*"] = n;
  } else if (n === numAt(r, ranks, i - 1)) delete next[code];
  else next[code] = n;
  return { ...r, ranks: next };
}
