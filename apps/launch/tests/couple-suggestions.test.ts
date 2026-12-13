import { test } from "node:test";
import assert from "node:assert/strict";
import { adjacentPairs, pairKeyOf } from "../src/routes/assist.ts";

// 夫妻自動配對建議（杜杜龍 2026-12-13）：相鄰 1+2、3+4；被排除就跳過前一位往後繼續；已是夫妻的人跳過。
test("相鄰兩位依序配對", () => {
  assert.deepEqual(adjacentPairs(["甲", "乙", "丙", "丁", "戊"], () => false, () => false), [["甲", "乙"], ["丙", "丁"]]);
});
test("按過不是夫妻：跳過前一位，從下一位繼續", () => {
  const no = new Set([pairKeyOf("甲", "乙")]);
  assert.deepEqual(adjacentPairs(["甲", "乙", "丙", "丁"], () => false, (a, b) => no.has(pairKeyOf(a, b))), [["乙", "丙"]]);
});
test("已經在夫妻名單裡的人跳過", () => {
  assert.deepEqual(adjacentPairs(["甲", "乙", "丙", "丁", "戊"], (n) => n === "甲" || n === "乙", () => false), [["丙", "丁"]]);
});
test("同一則重複的名字只算一次、順序不分", () => {
  assert.equal(pairKeyOf("乙 ", "甲"), pairKeyOf("甲", "乙"));
  assert.deepEqual(adjacentPairs(["甲", "甲", "乙"], () => false, () => false), [["甲", "乙"]]);
});

test("職稱被拆成單字的防呆", async () => {
  const { choppedTitles } = await import("../src/routes/assist.ts");
  assert.equal(choppedTitles(["劉", "愛", "梅"]), true);
  assert.equal(choppedTitles(["老大"]), false);
  assert.equal(choppedTitles(["師", "營養師"]), false);
});
