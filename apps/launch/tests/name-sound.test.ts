import { test } from "node:test";
import assert from "node:assert/strict";
import { nameSoundMatch, soundQuery, syllables } from "../src/phonetic-search.ts";

// 人名同音／錯字比對（杜杜龍 2026-12-10）
test("同音字找得到人名", () => {
  const s = syllables("洪穎淳");
  assert.ok(nameSoundMatch(s, soundQuery("洪引淳")));
  assert.ok(nameSoundMatch(s, soundQuery("紅英春")));
  assert.ok(nameSoundMatch(s, soundQuery("洪穎")));
});
test("三個字可以錯一個字，兩個字不行", () => {
  assert.ok(nameSoundMatch(syllables("陳志明"), soundQuery("陳大明")));
  assert.ok(!nameSoundMatch(syllables("陳志明"), soundQuery("王大")));
  assert.ok(!nameSoundMatch(syllables("洪穎淳"), soundQuery("洪大")));
});
test("一個中文字或英文不做讀音比對", () => {
  assert.deepEqual(soundQuery("洪"), []);
  assert.deepEqual(soundQuery("Renee"), []);
});
