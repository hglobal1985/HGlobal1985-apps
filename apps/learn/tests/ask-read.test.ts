/** 問 AI 的純函式：編號、挑段落、核對出處、整理回答、擋掉不該說的話。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { SpeechLine } from "../src/shared.ts";
import { type Passage, evidence, fit, guess, linesToPassages, pagesToPassages, placeOf, readMarks, textOf } from "../src/domains/ask/read.ts";
import { guarded, takeMore, tidy } from "../src/domains/ask/write.ts";

const line = (sec: number, text: string): SpeechLine => [sec, sec + 5, text, Math.floor(sec / 60)];
const TALK = [
  line(0, "大家好我是林示範"), line(6, "今天要跟大家分享忙碌的時候怎麼安排時間"),
  line(20, "我每天固定留三十分鐘給最重要的一件事先做完再看手機"), line(32, "連續做七天就會有感覺這是我自己的經驗跟大家講真的很有用"),
  line(60, "再來講被拒絕的時候怎麼辦"), line(66, "他拒絕的不是你這個人是現在的時機不對"), line(75, "我會先謝謝他的時間然後約下一次見面的日子"),
  line(120, "最後講新人的第一步"), line(126, "新人第一步就是列名單把認識的人都寫下來至少寫一百個"), line(140, "寫完再跟你的上手一起看誰先約"),
];
const PASSAGES: Passage[] = linesToPassages("l1", TALK, 1);

test("每一段大約九十個字、編號接著編；秒數照原本的", () => {
  assert.deepEqual(PASSAGES.map((p) => p.n), PASSAGES.map((_, i) => i + 1));
  assert.ok(PASSAGES.length >= 2 && PASSAGES.every((p) => textOf(p).length < 160));
  assert.equal(PASSAGES[0]!.parts[0]!.sec, 0);
  assert.equal(PASSAGES.flatMap((p) => p.parts).length, TALK.length, "一句都不能少");
  const next = linesToPassages("l2", TALK, PASSAGES.length + 1);
  assert.equal(next[0]!.n, PASSAGES.length + 1);
  const doc = pagesToPassages("l1", "a1", [{ n: 1, text: "封面", pics: [] }, { n: 2, text: "", pics: ["列名單的三個步驟\n先寫一百個"] }], 90);
  assert.deepEqual(doc.map((p) => [p.n, p.doc!.page]), [[90, 2]], "沒幾個字的那一頁不用給");
  const said = evidence({ talks: [{ id: "l1", title: "忙碌也能做", note: "林示範分享" }, { id: "l9", title: "沒有內容", note: "" }], passages: PASSAGES }, PASSAGES);
  assert.match(said, /^■ 第 1 場：忙碌也能做（林示範分享）\n\[1\] 大家好/);
  assert.doesNotMatch(said, /沒有內容/);
});

test("放得下就整份都給；放不下先放最相關的，順序不變", () => {
  assert.equal(fit(PASSAGES, "時間", 99_999), PASSAGES);
  const long: Passage[] = Array.from({ length: 200 }, (_, i) => ({ n: i + 1, lesson: `l${Math.floor(i / 50)}`, doc: null, parts: [{ sec: i * 20, text: i === 137 ? "被拒絕的時候先謝謝他的時間然後約下一次見面" : `這是第${i}段一般的內容講一些平常的事情沒有特別的重點` }] }));
  const some = fit(long, "被拒絕怎麼辦", 1500);
  assert.ok(some.some((p) => p.n === 138), "有講到的那一段一定在");
  assert.ok(some.reduce((n, p) => n + textOf(p).length + 7, 0) <= 1500);
  assert.deepEqual(some.map((p) => p.n), [...some.map((p) => p.n)].sort((a, b) => a - b));
  assert.ok(new Set(some.map((p) => p.lesson)).size >= 3, "剩下的空間平均取樣，每一場都有一點");
});

test("出處：號碼對得上那一句才算，不存在、對不上的不算；從最像的那一句開始播", () => {
  const nail = PASSAGES.find((p) => textOf(p).includes("三十分鐘"))!;
  const no = PASSAGES.find((p) => textOf(p).includes("名單"))!;
  const got = readMarks(`我每天固定留三十分鐘給最重要的一件事 [${nail.n}]。被拒絕的時候，先謝謝他的時間 [999]。`, PASSAGES);
  assert.equal(got.text, "我每天固定留三十分鐘給最重要的一件事。被拒絕的時候，先謝謝他的時間。");
  assert.deepEqual(got.cites.map((c) => [c.lesson, c.sec]), [["l1", 20]], "直接跳到那一句，不是整段的開頭");
  // 標錯段落（那一段根本沒講到）：不算。
  assert.deepEqual(readMarks(`把認識的人都寫下來，至少寫一百個 [${PASSAGES[0]!.n}]`, PASSAGES).cites.map((c) => c.sec).filter((s) => s !== null && s < 20), []);
  const both = readMarks(`先列名單，把認識的人都寫下來［${no.n}］`, PASSAGES);
  assert.equal(both.cites.length, 1, "全形括號也認得");
  // 標了很多段：畫面只列前四個，「誰看得到這一題」照全部算。
  const ways = ["列名單", "打電話", "約見面", "說故事", "送樣品", "常問候"];
  const many = readMarks(ways.map((x, i) => `先從${x}開始做起 [${i + 1}]`).join("。"), ways.flatMap((x, i) => linesToPassages(`m${i}`, [line(0, `我都是先從${x}開始做起的`)], i + 1)));
  assert.deepEqual([many.cites.length, many.uses], [4, ["m0", "m1", "m2", "m3", "m4", "m5"]]);
  const none = readMarks("這件事我沒有特別講過 [0]。", PASSAGES);
  assert.deepEqual([none.none, none.cites.length, none.text], [true, 0, "這件事我沒有特別講過。"]);
  assert.equal(guess("新人第一步就是列名單，把認識的人寫下來", PASSAGES)[0]!.lesson, "l1");
  assert.deepEqual(guess("今天天氣晴", PASSAGES), []);
  assert.equal(placeOf(9999, "被拒絕的時候先謝謝他的時間，再約下一次見面", PASSAGES)!.sec, 75, "號碼亂標時找最像的");
  assert.equal(placeOf(1, "完全沒有關係 xyz", PASSAGES), null);
});

test("整理回答：建議的下一題拿出來、來源清單和時間拿掉、編號挪到句號前面", () => {
  const a = takeMore("先做最重要的一件事。\n\n你明天想先留哪一段？\n接著問：每天 30 分鐘可以做什麼");
  assert.deepEqual(a, { text: "先做最重要的一件事。\n\n你明天想先留哪一段？", more: "每天 30 分鐘可以做什麼？" });
  assert.equal(takeMore("沒有建議").more, "");
  assert.equal(tidy("<think>想一想</think>**重點**是先做完。[12]\n- 第一\n(12:35)\n\n參考資料：\n1. 某某"), "重點是先做完[12]。\n・第一");
});

test("說能治病、保證收入的句子拿掉，補一句提醒；說「不能治療」的留著", () => {
  const a = guarded("每天喝水很好。吃了這個糖尿病就好了。記得早睡。");
  assert.equal(a, "每天喝水很好。記得早睡。\n\n產品不是藥品，身體不舒服請先找醫師。");
  assert.match(guarded("只要照做，你一定會月入十萬。"), /^每個人的收入和獎銜都不一樣/);
  const ok = "產品不能治療疾病，身體不舒服要找醫師。沒有人可以保證收入。";
  assert.equal(guarded(ok), ok);
  assert.equal(guarded("成為鑽石是我的目標。"), "成為鑽石是我的目標。");
});
