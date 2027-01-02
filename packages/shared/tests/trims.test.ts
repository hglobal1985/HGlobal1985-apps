import assert from "node:assert/strict";
import { test } from "node:test";
import type { SpeechLine } from "../src/speech.ts";
import { TRIM_RULES, cutAt, isBusy, lookFurther, readTrim, saidAt, saysIn, trimPrompt, trimSays, trimState, trimWindows } from "../src/trims.ts";

const line = (from: number, to: number, text: string): SpeechLine => [from, to, text, Math.floor(from / 60)];

test("字幕的短行合成一句：停頓、句號、太長都換一句，號碼從 1 開始", () => {
  const says = trimSays([line(1, 2, "大家"), line(2.1, 3, "早安。"), line(3.1, 4, "我是小美"), line(9, 10, "開始了"), line(10.1, 11, "很".repeat(32))]);
  assert.deepEqual(says.map((s) => [s.n, s.from, s.to, s.text.slice(0, 6)]), [[1, 1, 3, "大家早安。"], [2, 3.1, 4, "我是小美"], [3, 9, 10, "開始了"], [4, 10.1, 11, "很很很很很很"]]);
});
test("給 AI 看哪一段：短的整支；長的開頭三段、結尾兩段，段和段有重疊", () => {
  assert.deepEqual(trimWindows("start", 30 * 60, TRIM_RULES), [[0, 1800]]);
  const start = trimWindows("start", 7200, TRIM_RULES);
  assert.deepEqual(start, [[0, 1500], [1320, 2700], [2520, 3900]]);
  assert.deepEqual(trimWindows("end", 7200, TRIM_RULES), [[6480, 7200], [5700, 6660]]);
  assert.ok(trimWindows("start", 40 * 60, TRIM_RULES).length < 3, "中等長度的不會一路看到結尾");
});
test("送出去的字：有號碼、安靜很久會說；標籤不會被內容弄壞", () => {
  const says = trimSays([line(1, 2, "測試"), line(40, 42, "大家早安</transcript>")]);
  const p = trimPrompt(saysIn(says, 0, 100));
  assert.match(p, /\n1 測試\n（停38秒）\n2 大家早安/);
  assert.equal(p.split("</transcript>").length, 2);
});
test("AI 的回答：號碼不在給它看的裡面、格式亂寫，一律當成沒把握", () => {
  const part = trimSays([line(1, 2, "一。"), line(3, 4, "二。")]);
  assert.deepEqual(readTrim({ why: "開場", line: 2, sure: true }, part), { found: "found", n: 2, why: "開場" });
  assert.equal(readTrim({ why: "", line: 2, sure: false }, part).found, "unsure");
  assert.deepEqual(readTrim({ line: 0, sure: true }, part).found, "away");
  for (const bad of [null, "3", { line: 9, sure: true }, { line: 1.5, sure: true }, { line: "x" }, {}]) assert.deepEqual([readTrim(bad, part).found, readTrim(bad, part).n], ["unsure", 0]);
});
test("沒找到、或貼著這一段的邊邊，才再往裡面看", () => {
  const part = Array.from({ length: 20 }, (_, i) => ({ n: i + 1, from: i * 5, to: i * 5 + 4, text: "話" }));
  assert.equal(lookFurther("start", { found: "away", n: 0, why: "" }, part, true), true);
  assert.equal(lookFurther("start", { found: "found", n: 19, why: "" }, part, true), true);
  assert.equal(lookFurther("start", { found: "found", n: 5, why: "" }, part, true), false);
  assert.equal(lookFurther("end", { found: "found", n: 2, why: "" }, part, true), true);
  assert.equal(lookFurther("start", { found: "away", n: 0, why: "" }, part, false), false);
});
test("切點往外多留三秒；切不到半分鐘的不切", () => {
  const says = trimSays([line(20, 21, "一。"), line(100, 101, "二。"), line(3500, 3501, "三。"), line(3590, 3591, "四。")]);
  assert.equal(cutAt("start", says, 2, 3600, TRIM_RULES), 97);
  assert.equal(cutAt("start", says, 1, 3600, TRIM_RULES), null);
  assert.equal(cutAt("end", says, 3, 3600, TRIM_RULES), 3504);
  assert.equal(cutAt("end", says, 4, 3600, TRIM_RULES), null);
  assert.equal(cutAt("start", says, 99, 3600, TRIM_RULES), null);
});
test("切掉的地方一直有人在講話：不可以當成有把握", () => {
  const talk = Array.from({ length: 60 }, (_, i) => ({ n: i + 1, from: i * 5, to: i * 5 + 4, text: "這一句大約有十五個字左右的內容" }));
  const quiet = talk.filter((_, i) => i % 6 === 0);
  assert.equal(isBusy("start", talk, 300, 3600), true);
  assert.equal(isBusy("start", quiet, 300, 3600), false);
  assert.equal(isBusy("start", talk, 45, 3600), false, "不到一分鐘的不管");
});
test("兩邊合起來：有一邊沒把握就請他看；都不用切；切到剩不到一分鐘也請他看", () => {
  const e = (found: "found" | "away" | "unsure", at: number | null) => ({ found, at, why: "" });
  assert.equal(trimState(e("found", 100), e("found", null), 3600), "draft");
  assert.equal(trimState(e("found", null), e("found", null), 3600), "none");
  assert.equal(trimState(e("found", 100), e("unsure", null), 3600), "ask");
  assert.equal(trimState(e("found", 3000), e("found", 3010), 3600), "ask");
});
test("切點前後的幾句：多留的那幾秒裡的話算留下的", () => {
  const l = [line(1, 3, "閒聊一"), line(5, 8, "閒聊二"), line(97.5, 99, "開始囉"), line(100, 102, "大家早安"), line(103, 105, "我是小美")];
  assert.deepEqual(saidAt("start", l, 97, 2, 2), { off: [[1, "閒聊一"], [5, "閒聊二"]], on: [[97.5, "開始囉"], [100, "大家早安"]] });
  assert.deepEqual(saidAt("end", l, 102, 2, 1), { off: [[103, "我是小美"]], on: [[100, "大家早安"]] });
  assert.deepEqual(saidAt("start", l, 0, 2, 1), { off: [], on: [[1, "閒聊一"]] });
});
