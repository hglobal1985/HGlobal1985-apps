import assert from "node:assert/strict";
import { test } from "node:test";
import { adjacentPairs, pairKey } from "../src/pairs.ts";

const none = () => false;
test("可能是夫妻：兩位兩位配；已經是夫妻、單身、按過不是的，前一位跳過再往後配", () => {
  assert.deepEqual(adjacentPairs(["甲", "乙", "丙", "丁"], none, none), [["甲", "乙"], ["丙", "丁"]]);
  assert.deepEqual(adjacentPairs(["甲", "乙", "丙"], (n) => n === "甲", none), [["乙", "丙"]]);
  assert.deepEqual(adjacentPairs(["甲", "乙", "丙", "丁"], none, (a, b) => pairKey(a, b) === pairKey("乙", "甲")), [["乙", "丙"]]);
  assert.deepEqual(adjacentPairs(["甲", " 甲 ", "", "乙"], none, none), [["甲", "乙"]], "同一個名字只算一次");
  assert.deepEqual(adjacentPairs(["甲"], none, none), []);
});
