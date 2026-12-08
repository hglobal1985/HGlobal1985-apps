// 中心頁「列表」不列有勾指導單位的清單卡（杜杜龍 2026-12-08 永久）。
import { test } from "node:test";
import assert from "node:assert/strict";
import { centerListIds } from "../src/features/courses/center-list-ids.ts";

test("中心頁列表：有勾指導單位的清單卡不列，課程卡與沒勾的清單卡照常列", () => {
  const ids = centerListIds([
    { id: "a", isList: true, guidanceUnit: "寰宇總部" },
    { id: "b", isList: true, guidanceUnit: "" },
    { id: "c", isList: false, guidanceUnit: "寰宇總部" },
    { id: "d" },
  ]);
  assert.deepEqual(ids, ["b", "c", "d"]);
});
