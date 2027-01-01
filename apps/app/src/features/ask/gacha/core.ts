/** 扭蛋裡只有計算的部分：抽哪一題、放幾顆蛋、清單怎麼找（測試看 tests/gacha.test.ts）。 */
import { type AskBag, type AskBoard, sameAsk } from "@shared/asks.ts";

export type Item = { q: string; /** 第幾堂。 */ g: number };
/** 還沒問過的全部題目；剛送出去的那一題馬上拿掉，不等伺服器。關著的、AI 還沒有內容的沒有。 */
export function leftOf(board: Pick<AskBoard, "off" | "reads" | "bag" | "items">, going: { question: string } | null): AskBag {
  if (board.off || !board.reads || !board.bag) return { groups: [], list: [] };
  const asked = new Set([...board.items.filter((x) => x.mine && x.state !== "failed").map((x) => x.question), going?.question ?? ""].map(sameAsk));
  return { groups: board.bag.groups, list: board.bag.list.filter((x) => !asked.has(sameAsk(x.q))) };
}
/** 抽一題：這一次抽過的先不要再出現，全部都抽過了才重來；不會連續兩次一樣。roll＝0～1 的亂數。 */
export function drawOne(list: readonly Item[], seen: ReadonlySet<string>, last: string, roll: number): Item | null {
  const fresh = list.filter((x) => !seen.has(x.q));
  const pool = fresh.length ? fresh : list.filter((x) => x.q !== last);
  const from = pool.length ? pool : list;
  return from[Math.min(from.length - 1, Math.floor(roll * from.length))] ?? null;
}
/** 畫面上的每一顆什麼顏色：全部隨機，和是哪一堂課沒有關係（杜杜龍 2026-12-31）。放幾顆由後台設（eggs），不管題庫有幾題；一題都沒有才是空的。 */
export const ballsOf = (left: number, colors: number, roll: () => number, eggs: number): number[] => Array.from({ length: left ? eggs : 0 }, () => Math.floor(roll() * colors));
/** 清單：全部題目一路排下來，照字找。 */
export function findIn(list: readonly Item[], word: string): readonly Item[] {
  const plain = (x: string): string => x.replace(/\s+/g, "").toLowerCase();
  const w = plain(word);
  return w ? list.filter((x) => plain(x.q).includes(w)) : list;
}
/** 一顆蛋多大（半徑）：最大是畫面寬的一成，題目多就再小一點，整堆大約佔畫面的三分之一（杜杜龍 2027-01-01：原本太大顆）；再小手指就抓不準。 */
export const eggSize = (w: number, floor: number, n: number): number =>
  Math.max(18, Math.min(w * 0.1, 46, floor * 0.28, Math.max(26, Math.sqrt((w * Math.max(160, floor) * 0.3) / (Math.max(1, n) * Math.PI)))));
/** 「×幾」下面那一行：快到了才寫，剩幾下送幾次。 */
export const comboTip = (n: number, { per, give, rest }: { per: number; give: number; rest: number }): string => {
  const left = per - (n % per);
  return rest > 0 && n % per && left * 2 <= per ? `再 ${left} 下，送 ${give} 次` : "";
};
