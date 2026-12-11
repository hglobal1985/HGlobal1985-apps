import { test } from "node:test";
import assert from "node:assert/strict";
import { cnToInt, leadCnToArabic, syncTitle } from "../src/imports.ts";
import { asSyncDays } from "../src/contract/admin.ts";

// 開頭的國字數字改成阿拉伯數字（杜杜龍 2026-12-11）
test("國字數字轉整數", () => {
  assert.equal(cnToInt("一"), 1);
  assert.equal(cnToInt("十"), 10);
  assert.equal(cnToInt("十九"), 19);
  assert.equal(cnToInt("二十"), 20);
  assert.equal(cnToInt("二十一"), 21);
  assert.equal(cnToInt("一百零五"), 105);
});

test("只轉開頭、後面接分隔符號的數字", () => {
  assert.equal(leadCnToArabic("二十一：一場「中國好土壤」的較量"), "21：一場「中國好土壤」的較量");
  assert.equal(leadCnToArabic("一：安麗之美"), "1：安麗之美");
  assert.equal(leadCnToArabic("三年建廠的背後"), "三年建廠的背後");
  assert.equal(syncTitle("{標題}", "安麗價值系列｜十五：萬丈高樓平地起", null, ["安麗價值系列｜"], true), "15：萬丈高樓平地起");
  assert.equal(syncTitle("{標題}", "安麗價值系列｜十五：萬丈高樓平地起", null, ["安麗價值系列｜"]), "十五：萬丈高樓平地起");
});

test("同步週期只接受選項裡的天數", () => {
  assert.equal(asSyncDays(3), 3);
  assert.equal(asSyncDays(5), 7);
  assert.equal(asSyncDays("x"), 7);
});
