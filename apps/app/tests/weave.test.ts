/** AI助理的對話：兩邊來的通知照時間排在一起。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { weave } from "../src/features/notices/weave.ts";

const at = (...days: number[]) => days.map((d) => ({ at: `2026-12-${String(d).padStart(2, "0")}T00:00:00Z` }));
const days = (list: { at: string }[]) => list.map((x) => Number(x.at.slice(8, 10)));

test("舊的在上面、新的在下面；另外一邊的插在對的時間", () => {
  assert.deepEqual(days(weave(at(20, 15, 10), at(18, 12, 5), false)), [5, 10, 12, 15, 18, 20]);
  assert.deepEqual(days(weave([], at(3, 9), false)), [3, 9]);
  assert.deepEqual(days(weave(at(2, 1), [], true)), [1, 2]);
});
test("還有更舊的沒拿到時，比那更舊的先不放，往上捲才不會插進中間；全部拿到了才放", () => {
  assert.deepEqual(days(weave(at(20, 15, 10), at(18, 5), true)), [10, 15, 18, 20]);
  assert.deepEqual(days(weave(at(20, 15, 10, 4), at(18, 5), false)), [4, 5, 10, 15, 18, 20]);
});
test("同一個時間的：自己這邊的排前面，順序不會每次不一樣", () => {
  const own = [{ at: "2026-12-10T00:00:00Z", who: "這邊" }];
  assert.deepEqual(weave(own, [{ at: "2026-12-10T00:00:00Z", who: "那邊" }], false).map((x) => x.who), ["這邊", "那邊"]);
});
