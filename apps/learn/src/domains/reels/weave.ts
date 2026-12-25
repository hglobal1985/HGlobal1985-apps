/** 短影音中間插什麼、插在第幾支後面：從頭算一次，所以一批一批給也接得上。 */
import type { ReelRules } from "../../shared.ts";

export type Slot = "posters" | "picks" | "promo";
/**
 * 每 edmEvery 支插「課表與活動」、每 picksEvery 支插「為你推薦」、訪客每 promoEvery 支插一次邀請（0＝不插）。
 * 同一個位置撞到兩種時只放一種（課表 → 推薦 → 邀請），其他往後挪一支，不會兩頁連在一起。
 * 回傳：第幾支（從 1 算）後面 → 插哪一種；只算到第 upto 支。
 */
export function slotsOf(s: Pick<ReelRules, "edmEvery" | "picksEvery" | "promoEvery">, guest: boolean, upto: number): Map<number, Slot> {
  const every: [Slot, number][] = [["posters", s.edmEvery], ["picks", s.picksEvery], ["promo", guest ? s.promoEvery : 0]];
  const due = new Set<Slot>();
  const out = new Map<number, Slot>();
  for (let n = 1; n <= upto; n++) {
    for (const [slot, k] of every) if (k > 0 && n % k === 0) due.add(slot);
    const next = every.find(([slot]) => due.has(slot))?.[0];
    if (!next) continue;
    due.delete(next);
    out.set(n, next);
  }
  return out;
}
