// 中心頁的列表、縮圖、檔案不列有勾指導單位的卡（課程卡、清單卡都一樣；杜杜龍 2026-12-08 永久）。
import { test } from "node:test";
import assert from "node:assert/strict";
import { centerListIds, isCenterOwnCard } from "../src/features/courses/center-list-ids.ts";

test("中心頁：有勾指導單位的課程卡、清單卡都不列，沒勾的照常列", () => {
  const ids = centerListIds([
    { id: "a", guidanceUnit: "寰宇總部" },
    { id: "b", guidanceUnit: "" },
    { id: "c", guidanceUnit: "寰宇總部" },
    { id: "d" },
    { id: "e", guidanceUnit: null },
  ]);
  assert.deepEqual(ids, ["b", "d", "e"]);
  assert.equal(isCenterOwnCard({ guidanceUnit: "寰宇總部" }), false);
});
