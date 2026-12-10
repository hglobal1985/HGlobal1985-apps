import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeTitles } from "../src/core/title-sync.ts";

test("職稱彙整：只加不刪、不重複、保留原本順序", () => {
  assert.deepEqual(mergeTitles(["老師"], ["醫師", "老師"]), { list: ["老師", "醫師"], changed: true });
  assert.deepEqual(mergeTitles(["老師", "醫師"], ["醫師"]), { list: ["老師", "醫師"], changed: false });
  assert.deepEqual(mergeTitles([], []), { list: [], changed: false });
});

test("職稱彙整：最多 20 個", () => {
  const cur = Array.from({ length: 19 }, (_, i) => `t${i}`);
  const r = mergeTitles(cur, ["a", "b"]);
  assert.equal(r.list.length, 20);
  assert.equal(r.list[19], "a");
});
