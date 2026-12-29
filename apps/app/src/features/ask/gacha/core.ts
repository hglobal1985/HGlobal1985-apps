/** 扭蛋裡只有計算的部分：抽哪一題、每一顆蛋寫什麼、清單怎麼分（測試看 tests/gacha.test.ts）。 */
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
/** 蛋上面的字：課名去掉標點，最多八個字、分兩行。英文照字分，一行一個字。 */
export function labelOf(title: string): string[] {
  const words = title.replace(/[\p{P}\p{S}]+/gu, " ").trim().split(/\s+/).filter(Boolean);
  const chars = [...words.join("")];
  if (!chars.some((x) => x.charCodeAt(0) > 0x2e80)) return words.slice(0, 2).map((x) => x.slice(0, 8));
  if (chars.length <= 4) return [chars.join("")];
  const cut = chars.length > 8 ? 4 : Math.ceil(chars.length / 2);
  return [chars.slice(0, cut).join(""), chars.slice(cut, 8).join("")];
}
/** 畫面上放幾顆、每一顆是哪一堂：每一堂輪流，題目少就少放幾顆。 */
export function ballsOf(bag: AskBag, max: number): number[] {
  const n = Math.min(max, bag.list.length);
  const g = bag.groups.map((_, i) => i).filter((i) => bag.list.some((x) => x.g === i));
  return g.length ? Array.from({ length: n }, (_, i) => g[i % g.length]!) : [];
}
/** 清單：照字找；一堂一組，沒有題目的那一組不列。only＝只看哪一堂。 */
export function sections(bag: AskBag, only: number | null, word: string): { g: number; items: Item[] }[] {
  const w = word.replace(/\s+/g, "").toLowerCase();
  const has = (x: string): boolean => x.replace(/\s+/g, "").toLowerCase().includes(w);
  return bag.groups.flatMap((group, g) => {
    if (only !== null && only !== g) return [];
    const whole = !w || has(group.title) || has(group.sub);
    const items = bag.list.filter((x) => x.g === g && (whole || has(x.q)));
    return items.length ? [{ g, items }] : [];
  });
}
