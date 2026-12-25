/** 雲端花費的計算。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { amountText, costDays, costHot, type CostItem, costSort, fileMonthUsd, guessUsd, twdText } from "../src/cost.ts";

const NAMES = { d1Read: "資料庫讀取", ai: "AI 運算" };
test("每天多花的錢＝兩天的累計相減；漏記的算在下一次記到的那天", () => {
  const rows = [
    { day: "2026-12-12", item: "d1Read", usd: 0.5 },
    { day: "2026-12-13", item: "d1Read", usd: 0.5 }, { day: "2026-12-13", item: "ai", usd: 0.2 },
    { day: "2026-12-15", item: "d1Read", usd: 2 }, { day: "2026-12-15", item: "ai", usd: 0.2 },
    { day: "2026-12-11", item: "d1Read", usd: 99 },
  ];
  const days = costDays(rows, "2026-12-12", "2026-12-16", NAMES);
  assert.deepEqual(days.map((d) => [d.day.slice(8), d.usd]), [["12", 0.5], ["13", 0.2], ["14", 0], ["15", 1.5], ["16", 0]]);
  assert.deepEqual(days[3]!.top, [{ name: "資料庫讀取", usd: 1.5 }]);
});
test("期中才開始記：之前的寫不知道，第一天不會突然很高", () => {
  const days = costDays([{ day: "2026-12-14", item: "ai", usd: 3 }, { day: "2026-12-15", item: "ai", usd: 3.5 }], "2026-12-12", "2026-12-15", NAMES);
  assert.deepEqual(days.map((d) => d.usd), [null, null, 0, 0.5]);
  assert.deepEqual(costDays([], "2026-12-12", "2026-12-13", NAMES).map((d) => d.usd), [null, null]);
});
test("估到期末：照最近幾天，今天不算；看不出來就不亂猜", () => {
  const day = (usd: number | null) => ({ day: "", usd, top: [] });
  assert.equal(guessUsd(3, [day(1), day(1), day(1), day(9)], 10), 13);
  assert.equal(guessUsd(3, [day(null), day(1), day(9)], 10), null);
  assert.equal(guessUsd(0, [day(0), day(0), day(0)], 10), 0);
});
test("金額、用量的寫法", () => {
  assert.deepEqual([0, 0.001, 0.01, 1, 40].map(twdText), ["0 元", "不到 1 元", "不到 1 元", "32 元", "1,280 元"]);
  assert.deepEqual([0, 0.004, 3.456, 45.67, 12345.6].map(amountText), ["0", "不到 0.01", "3.46", "45.7", "12,346"]);
});
test("要注意的排前面；檔案一個月多少錢", () => {
  const item = (id: string, share: number, usd = 0, unknown = false): CostItem => ({ id, name: id, used: 0, included: 1, unit: "", share, usd, now: null, period: "這期", unknown });
  assert.deepEqual(costSort([item("a", 0.1), item("b", 0.9), item("c", 0.5), item("d", 2, 1), item("e", 0, 0, true)]).map((x) => x.id), ["d", "b", "e", "c", "a"]);
  assert.equal(costHot(item("x", 0.79)), false);
  assert.equal(fileMonthUsd(9.9), 0);
  assert.equal(Math.round(fileMonthUsd(1000, Date.UTC(2027, 5, 1)) * 10) / 10, 18.3);
});
