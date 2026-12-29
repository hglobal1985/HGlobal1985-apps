/** 截圖的純計算：點一則範圍怎麼變、長的怎麼切成好幾張。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { countOf, cutPages, spanOf, tapped, type Shot } from "@/features/chat/shot-core.ts";

const keys = ["a", "b", "c", "d", "e"];
test("從長按的那一則開始，點上面、點下面都選得到；重設以後從新點的那一則開始", () => {
  let s: Shot = { a: "c", b: "c" };
  assert.equal(countOf(keys, s), 1);
  s = tapped(keys, s, "e");
  assert.deepEqual([spanOf(keys, s), countOf(keys, s)], [[2, 4], 3]);
  s = tapped(keys, s, "a");
  assert.deepEqual([spanOf(keys, s), countOf(keys, s)], [[0, 2], 3]);
  s = tapped(keys, null, "d");
  assert.deepEqual([spanOf(keys, s), countOf(keys, null)], [[3, 3], 0]);
});
test("選好的那一則不見了：當作沒選，不會截錯", () => {
  assert.equal(spanOf(keys, { a: "x", b: "c" }), null);
  assert.deepEqual(tapped(keys, { a: "x", b: "c" }, "b"), { a: "b", b: "b" });
});
test("一張放得下就一張；太長的切在兩則中間；單獨一則就太長的從中間切；接起來剛好是全部", () => {
  assert.deepEqual(cutPages(0, 500, [0, 200], 1000), [[0, 500]]);
  assert.deepEqual(cutPages(0, 2500, [0, 700, 900, 1700], 1000), [[0, 900], [900, 1700], [1700, 2500]]);
  assert.deepEqual(cutPages(0, 2500, [0], 1000), [[0, 1000], [1000, 2000], [2000, 2500]]);
  assert.deepEqual(cutPages(-300, 900, [-300, 100], 800), [[-300, 100], [100, 900]]);
});
