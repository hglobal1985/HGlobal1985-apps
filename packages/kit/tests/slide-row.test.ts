import assert from "node:assert/strict";
import { test } from "node:test";
import { goesOn, isSlide, labelSize, slideFit } from "../src/ui/slide-row-types.ts";

test("左右滑還是上下捲：直的比較多就讓畫面捲動", () => {
  assert.equal(isSlide(4, 3), null);
  assert.equal(isSlide(14, 3), true);
  assert.equal(isSlide(-14, 3), true);
  assert.equal(isSlide(10, 12), false);
  assert.equal(isSlide(12, 10), false);
});
test("滑得夠遠、或滑得夠快才算", () => {
  assert.equal(goesOn(-60, 900), true);
  assert.equal(goesOn(30, 60), true);
  assert.equal(goesOn(30, 400), false);
  assert.equal(goesOn(8, 5), false);
});
test("工具列留著頭像；放不下時蓋滿整列，每一顆還是按得到", () => {
  assert.deepEqual(slideFit(356, 72, 5), { left: 72, cell: 56.8 });
  const small = slideFit(286, 96, 5);
  assert.equal(small.left, 0);
  assert.ok(small.cell >= 48);
});
test("字放到最大也不會超出格子", () => {
  assert.equal(labelSize(13, 57, 2), 13);
  assert.ok(labelSize(30, 57, 2) * 2 <= 57);
});
