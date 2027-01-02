import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanRibbons } from "../../shared/src/settings/ribbons.ts";
import { amountText, dayRange, minutesText, whenTag, whoText } from "../src/content/say.ts";
import { fitBlock, keepsWords } from "../src/ui/fit-line.ts";
import { byWord, wordsOf } from "../src/ui/words.ts";

test("日期標：倒數、明天、今天、進行中、已結束；沒有日期不標", () => {
  const t = "2026-12-25";
  assert.equal(whenTag("2027-01-10", null, t), null, "倒數預設關著（杜杜龍 2026-12-28）");
  const on = cleanRibbons({ soon: { on: true } });
  assert.equal(whenTag("2027-01-10", null, t, on)?.label, "倒數 16 天");
  assert.equal(whenTag("2026-12-26", "2026-12-28", t, on)?.label, "明天");
  assert.equal(whenTag("2026-12-25", null, t, on)?.label, "今天");
  // 「進行中」「已結束」平常不標，後台打開才標；字也可以改。
  assert.equal(whenTag("2026-12-20", "2026-12-25", t), null);
  assert.equal(whenTag("2026-12-20", null, t), null);
  const all = cleanRibbons({ now: { on: true }, over: { on: true, text: "結束了" }, soon: { on: true, text: "還有 {n} 天" } });
  assert.deepEqual(whenTag("2026-12-20", "2026-12-25", t, all), { label: "進行中", over: false });
  assert.deepEqual(whenTag("2026-12-20", null, t, all), { label: "結束了", over: true });
  assert.equal(whenTag("2027-01-10", null, t, all)?.label, "還有 16 天");
  assert.equal(whenTag("2027-01-10", null, t, cleanRibbons({ soon: { on: false } })), null);
  assert.equal(whenTag(null, null, t), null);
});
test("日期範圍、長度、幾個教材、分享人", () => {
  assert.equal(dayRange("2026-12-26", null, "2026-12-25"), "12/26（六）");
  assert.equal(dayRange("2027-01-10", "2027-01-12", "2026-12-25"), "2027/1/10–1/12");
  assert.deepEqual([minutesText(45), minutesText(60), minutesText(90)], ["45 分鐘", "1 小時", "1 小時 30 分"]);
  assert.equal(amountText(12, 0), "12 個教材");
  const who = (name: string) => ({ id: name, name, rank: "", title: "", role: "speaker" as const });
  assert.equal(whoText(["甲", "乙", "甲"].map(who)), "甲、乙");
  assert.equal(whoText(["甲", "乙", "丙", "丁"].map(who)), "甲、乙等 4 位");
});
test("標題換行不切斷詞：單一個字、標點跟著前一個詞，左括號跟著後面", () => {
  assert.deepEqual(wordsOf("成功之夜 2026"), ["成功", "之夜", "2026"]);
  assert.deepEqual(wordsOf("示範二中心 免費說明會"), ["示範二", "中心", "免費", "說明會"]);
  assert.deepEqual(wordsOf("幹部培訓（指定邀請）"), ["幹部", "培訓", "（指定", "邀請）"]);
  assert.deepEqual(wordsOf("上架以後，會自己出現"), ["上架", "以後，", "會自己", "出現"]);
  assert.equal(byWord("免費說明會 2").replace(/\u200B/g, "|"), "免費|說明會 2");
  assert.ok(keepsWords("官方活動資料", 60, 28) && !keepsWords("官方活動資料", 50, 28));
});
test("文字封面：字短就大、字長就小，一定放得進框", () => {
  assert.equal(fitBlock("表揚大會", 200, 100, 40, 10), 40);
  const small = fitBlock("示範一中心 領導力課程 第三梯次 進階班", 200, 100, 40, 10);
  assert.ok(small < 40 && small > 14);
  assert.ok(fitBlock("很長很長的課程名稱".repeat(8), 100, 56, 40, 10) >= 10);
});
