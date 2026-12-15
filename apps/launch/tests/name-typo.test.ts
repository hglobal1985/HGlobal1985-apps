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

import { nameRelated, nameVariant } from "../src/phonetic-search.ts";
test("全站人名關聯：只有字面包含或同音錯字才算（陳太容不會跳出小太陽咖咖爸、陳宜觀、陳信德）", () => {
  assert.equal(nameRelated("陳太容", "陳泰榮"), true);
  assert.equal(nameRelated("陳太容", "小太陽咖咖爸"), false);
  assert.equal(nameRelated("陳太容", "陳宜觀"), false);
  assert.equal(nameRelated("陳太容", "陳信德"), false);
  assert.equal(nameRelated("泰榮", "陳泰榮"), true);
  assert.equal(nameRelated("renee", "謝婉如Renee"), true);
});
test("同一個名字的不同寫法：空白全半形、同音、3 字以上錯多少一字；兩字不差一字", () => {
  assert.equal(nameVariant("陳 泰榮", "陳泰榮"), true);
  assert.equal(nameVariant("陳太榮", "陳泰榮"), true);
  assert.equal(nameVariant("陳泰", "陳泰榮"), false);
  assert.equal(nameVariant("陳泰榮", "陳泰榮先"), true);
  assert.equal(nameVariant("陳明", "陳亮"), false);
  assert.equal(nameVariant("陳泰榮", "陳泰榮"), false);
});

test("打到一半的同音字也要有關聯詞（陳太→陳泰榮）", async () => {
  const { nameRelated, nameVariant } = await import("../src/phonetic-search.ts");
  assert.ok(nameRelated("陳太", "陳泰榮"));
  assert.ok(nameRelated("陳太", "曾采婕&陳泰榮"));
  assert.ok(nameRelated("太容", "陳泰榮"));
  assert.ok(nameRelated("陳太榕", "陳泰榮"));
  // 只有一個字讀音一樣的不算
  assert.ok(!nameRelated("陳太", "小太陽咖咖爸"));
  assert.ok(!nameRelated("陳太", "陳宜觀"));
  // 判斷同一人的不同寫法不放寬
  assert.ok(!nameVariant("陳太", "陳泰榮"));
});

test("特殊關聯詞：打到同一組任何一個名字，其他名字都列出", async () => {
  const { aliasMatches } = await import("../src/core/name-aliases.ts");
  const g = [["王老師", "王儷凱", "Tracy", "王淑貞", "Tracy Wang"]];
  assert.deepEqual(await aliasMatches(g, "王老師"), ["王儷凱", "Tracy", "王淑貞", "Tracy Wang"]);
  assert.ok((await aliasMatches(g, "tra")).includes("王儷凱"));
  assert.ok((await aliasMatches(g, "王麗凱")).includes("Tracy")); // 錯一個字也算
  assert.deepEqual(await aliasMatches(g, "陳泰榮"), []);
});
