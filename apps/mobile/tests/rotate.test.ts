import assert from "node:assert/strict";
import { test } from "node:test";
import { splitTitles } from "../src/lib/rotate.ts";

test("多職稱拆開輪播（杜杜龍 2026-12-10）", () => {
  assert.deepEqual(splitTitles("印刷公司老闆、北醫健康管理師，大學資管系老師"), ["印刷公司老闆", "北醫健康管理師", "大學資管系老師"]);
  assert.deepEqual(splitTitles("房地產"), ["房地產"]);
  assert.deepEqual(splitTitles(" A、A ,B "), ["A", "B"]);
  assert.deepEqual(splitTitles(""), []);
});
