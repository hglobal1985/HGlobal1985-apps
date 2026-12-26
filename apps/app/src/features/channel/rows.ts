/** 動態牆怎麼排：四張大卡，接一組直的小格（輪流一列、兩列），再四張大卡…照伺服器給的順序往下放。純計算（測試看 tests/channel.test.ts）。 */
export type FeedRow<T> = { key: string; tall: boolean; cards: T[] };

/** per＝大卡一列幾張；直的小格一列是它的兩倍。還有下一頁時，湊不滿的那一組先不畫，已經畫出來的就不會再變。 */
export function feedRows<T extends { id: string }>(items: readonly T[], per: number, done: boolean): FeedRow<T>[] {
  const out: FeedRow<T>[] = [];
  const big = Math.ceil(4 / per) * per;
  let at = 0;
  for (let round = 0; at < items.length; round++) {
    const tall = round % 2 === 1;
    const [cols, want] = tall ? [per * 2, per * 2 * (round % 4 === 1 ? 1 : 2)] : [per, big];
    const part = items.slice(at, at + want);
    if (part.length < want && !done) break;
    at += part.length;
    // 最後面湊不滿一列的直格，改用大卡放，不留空位。
    const [w, narrow] = tall && part.length < cols ? [per, false] : [cols, tall];
    for (let i = 0; i < part.length; i += w) out.push({ key: part[i]!.id, tall: narrow, cards: part.slice(i, i + w) });
  }
  return out;
}
