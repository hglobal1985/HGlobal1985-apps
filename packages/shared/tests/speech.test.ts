import assert from "node:assert/strict";
import { test } from "node:test";
import { type SpeechLine, speechDiff, speechFile, speechFind, speechMark, speechNow, speechParagraphs, speechPlain } from "../src/speech.ts";
import { clock } from "../src/time.ts";

const L: SpeechLine[] = [
  [1, 3, "大家好，我是林示範。", 0],
  [3.2, 6, "今天要講團隊", 0],
  [6, 9, "合作的力量。", 0],
  [61, 64, "Amway 的 SOP 很重要，", 1],
  [64, 70, "團隊合作才走得遠！", 1],
];

test("找一句話：標點、空白、大小寫都不管；跨兩句的算在開始的那一句", () => {
  assert.equal(speechPlain("Amway 的 SOP，很重要"), "amway的sop很重要");
  assert.deepEqual(speechFind(L, "團隊合作"), [1, 4]);
  assert.deepEqual(speechFind(L, "amway的sop"), [3]);
  assert.deepEqual(speechFind(L, "林示範今天"), [0]);
  assert.deepEqual([speechFind(L, "沒有講過"), speechFind(L, "，。"), speechFind([], "x")], [[], [], []]);
});
test("圈起來：中間隔著標點也圈得到；跨句的圈不到就不圈", () => {
  assert.deepEqual(speechMark("我們說「團隊、合作」最重要", "團隊合作"), ["我們說「", "團隊、合作", "」最重要"]);
  assert.deepEqual(speechMark("Amway 的 SOP", "way 的 s"), ["Am", "way 的 S", "OP"]);
  assert.equal(speechMark("今天要講團隊", "團隊合作"), null);
  assert.equal(speechMark("a+b", "+"), null);
});
test("現在講到哪一句：空檔算上一句，講完很久就沒有", () => {
  assert.deepEqual([0, 1, 3.1, 5, 6.5, 10.9, 12, 62, 73].map((s) => speechNow(L, s)), [-1, 0, 0, 1, 2, 2, -1, 3, -1]);
  assert.equal(speechNow([], 5), -1);
});
test("一段一段：每一分鐘一定換段；下載的文字前面有時間", () => {
  assert.deepEqual(speechParagraphs(L).map((p) => p.length), [3, 2]);
  assert.equal(speechFile(L, clock), "0:01　大家好，我是林示範。今天要講團隊合作的力量。\n\n1:01　Amway 的 SOP 很重要，團隊合作才走得遠！");
});
test("改了哪幾個字：只圈不一樣的那一段；多寫、刪掉、整句換都對", () => {
  assert.deepEqual(speechDiff("我講錯扭崔萊了", "我講錯紐崔萊了"), ["我講錯", "扭", "紐", "崔萊了"]);
  assert.deepEqual(speechDiff("今天很好", "今天真的很好"), ["今天", "", "真的", "很好"]);
  assert.deepEqual(speechDiff("嗯嗯今天", "今天"), ["", "嗯嗯", "", "今天"]);
  assert.deepEqual(speechDiff("好好好", "好好"), ["好好", "好", "", ""]);
  assert.deepEqual(speechDiff("甲", "乙"), ["", "甲", "乙", ""]);
});
