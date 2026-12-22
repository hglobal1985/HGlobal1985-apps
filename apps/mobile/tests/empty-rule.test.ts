import assert from "node:assert/strict";
import { test } from "node:test";
import { hideEmptyCard, shownBlocks } from "../src/features/courses/empty-rule.ts";

test("上拉選單：沒有內容的區塊一律不列，順序不變", () => {
  const blocks = [{ id: "a", count: 23 }, { id: "b", count: 0 }, { id: "c", count: 1 }, { id: "d", count: 0 }];
  assert.deepEqual(shownBlocks({ blocks }).map((b) => b.id), ["a", "c"]);
  assert.deepEqual(shownBlocks({ blocks: [{ id: "x", count: 0 }] }), []);
});

test("空的卡片：平常不顯示；有原價、還沒開始的課程照常列出", () => {
  assert.equal(hideEmptyCard({ paid: false, materialCount: 0 }, false), true);
  assert.equal(hideEmptyCard({ paid: true, materialCount: 0 }, false), false);
  assert.equal(hideEmptyCard({ paid: false, materialCount: 0 }, true), false);
  assert.equal(hideEmptyCard({ paid: false, materialCount: 3 }, false), false);
});
