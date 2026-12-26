/** 「可能是夫妻」：表揚大會的上台名單裡，兩位兩位排在一起的常常是夫妻。只是建議，杜杜龍按「是」才綁定。 */
import { norm } from "./text.ts";

/** id＝會員或人名簿的編號；null＝名冊上還沒有這個人，或不只一位這樣叫（綁定時給名字）。 */
export type PairSide = { name: string; id: string | null; registered: boolean };
export type CouplePair = { key: string; a: PairSide; b: PairSide; /** 一起出現在幾筆教材。 */ n: number; course: { id: string; title: string; lesson: string } };
/** 按過「不是夫妻」（兩個名字）或「單身」（一個名字）的：以後不再問，可以拿回來。 */
export type PairSkip = { key: string; names: string[]; at: string };
export type PairPage = { series: string; list: CouplePair[]; skipped: PairSkip[] };

/** 誰排前面都算同一對。 */
export const pairKey = (...names: string[]): string => names.map(norm).sort().join("|");

/**
 * 照上台順序兩位兩位配：其中一位已經是夫妻、單身，或這一對按過「不是」→ 前一位跳過，從下一位繼續往後配。
 * 同一個名字只算一次。
 */
export function adjacentPairs(names: readonly string[], out: (name: string) => boolean, no: (a: string, b: string) => boolean): [string, string][] {
  const list = [...new Map(names.map((n) => [norm(n), n.trim()])).entries()].filter(([k]) => k).map(([, n]) => n);
  const pairs: [string, string][] = [];
  for (let i = 0; i + 1 < list.length; ) {
    const [a, b] = [list[i]!, list[i + 1]!];
    if (out(a) || out(b) || no(a, b)) i++;
    else {
      pairs.push([a, b]);
      i += 2;
    }
  }
  return pairs;
}
