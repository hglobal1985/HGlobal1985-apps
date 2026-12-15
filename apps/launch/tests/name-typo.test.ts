import { test } from "node:test";
import assert from "node:assert/strict";
import { nameTypoMatch } from "../src/phonetic-search.ts";

test("同音字：每個字讀音一樣就算", () => {
  assert.equal(nameTypoMatch("陳太榮", "陳泰榮"), true);
  assert.equal(nameTypoMatch("林志明", "林智銘"), true);
  assert.equal(nameTypoMatch("志明", "智銘"), true);
});
test("錯字：3 個字以上只錯 1 個字", () => {
  assert.equal(nameTypoMatch("增采婕", "曾采婕"), true);
  assert.equal(nameTypoMatch("陳太傑", "陳泰榮"), false);
});
test("兩個字的名字不容許差一字（讀音不同）", () => {
  assert.equal(nameTypoMatch("陳明", "陳亮"), false);
  assert.equal(nameTypoMatch("陳明", "張明"), false);
});
test("讀音相近但不相關的名字不算（杜杜龍 2026-12-13）", () => {
  assert.equal(nameTypoMatch("陳怡傑", "陳宜觀"), false);
  assert.equal(nameTypoMatch("陳怡傑", "曾采婕"), false);
});
test("完全一樣、字數不同、英文都不算", () => {
  assert.equal(nameTypoMatch("陳泰榮", "陳泰榮"), false);
  assert.equal(nameTypoMatch("陳泰", "陳泰榮"), false);
  assert.equal(nameTypoMatch("Renee", "Renne"), false);
});
