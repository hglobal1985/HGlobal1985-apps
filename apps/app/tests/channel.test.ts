/** 動態牆怎麼排：大卡和直的小格輪流，湊不滿的先不畫。 */
import assert from "node:assert/strict";
import test from "node:test";
import { feedRows } from "@/features/channel/rows.ts";

const cards = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `c${i}` }));
const say = (n: number, per: number, done: boolean) => feedRows(cards(n), per, done).map((r) => `${r.tall ? "直" : "大"}${r.cards.length}`).join(" ");

test("手機：四張大卡、一列直的、四張大卡、兩列直的", () => {
  assert.equal(say(14, 1, false), "大1 大1 大1 大1 直2 大1 大1 大1 大1 直2 直2");
});
test("還有下一頁時，湊不滿的那一組先不畫；載入更多以後前面的不變", () => {
  assert.equal(say(5, 1, false), "大1 大1 大1 大1");
  const [a, b] = [feedRows(cards(12), 1, false), feedRows(cards(30), 1, false)];
  assert.deepEqual(b.slice(0, a.length), a);
  // 每一張都還在、照原本的順序。
  assert.deepEqual(feedRows(cards(31), 1, true).flatMap((r) => r.cards.map((c) => c.id)), cards(31).map((c) => c.id));
});
test("到底了：剩下的全部畫出來，直格湊不滿一列的改用大卡", () => {
  assert.equal(say(5, 1, true), "大1 大1 大1 大1 大1");
  assert.equal(say(2, 1, true), "大1 大1");
  assert.equal(say(0, 1, true), "");
});
test("平板兩欄、電腦三欄", () => {
  assert.equal(say(8, 2, false), "大2 大2 直4");
  assert.equal(say(12, 3, false), "大3 大3 直6");
});
