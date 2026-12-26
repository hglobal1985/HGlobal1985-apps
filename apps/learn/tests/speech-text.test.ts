/** 逐字稿的純計算：斷句、對時間軸、拿掉 AI 編的字、專有名詞、校稿的回答能不能收。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Cut, dropWhisperHallucinations, retimeCues, splitSentences, whisperCues, whisperGuardOpts } from "../src/domains/speech/cut.ts";
import { parseFixes } from "../src/domains/speech/polish-text.ts";
import { traditional } from "../src/kernel/trad.ts";
import { changedPart, hintOf, makeFixer, parseWordLines, splitWrongs, termsFrom } from "../src/domains/speech/words.ts";
import { cueText, speechParagraphs, speechText, type SpeechLine } from "../src/shared.ts";

test("改過的文字放回原本的時間軸：標點留著，時間照原本的字", () => {
  const old: Cut[] = [[0, 2, "我要感謝我的媽媽"], [2, 5, "幫我生得還可以"]];
  const out = retimeCues(old, "我要感謝我的媽媽，幫我生的還可以。", 18);
  assert.equal(out.map((c) => c[2]).join(""), "我要感謝我的媽媽，幫我生的還可以。");
  assert.equal(out[0]![0], 0);
  assert.equal(out[out.length - 1]![1], 5);
  for (let i = 1; i < out.length; i++) assert.ok(out[i]![0] >= out[i - 1]![0]);
  assert.deepEqual(retimeCues(old, "", 18), []);
  const long = retimeCues(old, "一二三四五六七八九十一二三四五六七八九十一二三四五", 10).map((c) => c[2].length);
  assert.ok(Math.max(...long) <= 10 && Math.max(...long) - Math.min(...long) <= 1, "沒有標點的長句平均分，不是湊滿十個字切一刀");
});
test("斷句：停在標點，不照固定字數", () => {
  const out = splitSentences("大銷售與服務。對，我們邀請到陳示範創辦人白金，他跟我們分享。因為其實他在踏入這個環境之後，他一開始只是因為對料理有興趣才進來。", 18);
  assert.equal(out[0], "大銷售與服務。");
  assert.ok(out.every((l) => /[。！？，、]$/.test(l)), JSON.stringify(out));
});
test("刪掉幾句以後，剩下的句子時間不變", () => {
  const old: Cut[] = [[0, 5, "大家好我是包示範"], [5, 10, "今天要分享健管四十五"], [10, 20, "中間這一大段我等一下會刪掉不要了"], [20, 25, "那個改善了我整個的消化系統"], [25, 30, "謝謝大家"]];
  const cut = retimeCues(old, "大家好，我是包示範。今天要分享健管四十五。那個改善了我整個的消化系統。謝謝大家。", 18);
  const at = (list: Cut[], key: string) => list.find((c) => c[2].includes(key))!;
  assert.equal(at(cut, "健管四十五")[0], 5);
  assert.equal(at(cut, "消化系統")[0], 20);
  assert.equal(at(cut, "謝謝大家")[0], 25);
  assert.ok(!cut.some((c) => c[2].includes("刪掉")));
  assert.equal(at(retimeCues(old, "那個改善了我整個的消化系桶。謝謝大家。", 18), "謝謝大家")[0], 25);
  const add = at(retimeCues(old, "大家好，我是包示範。現場掌聲鼓勵鼓勵。謝謝大家。", 18), "掌聲");
  assert.ok(add[0] >= 5 && add[1] <= 25);
});
test("聽寫回來的字切成句子：逗號、停頓；段落接起來一起切", () => {
  const said = "在我們鎖定了調理氣血這個重要的健康需求之後,我們就去傳統的中醫理論和我們的臨床經驗裡面找答案。";
  const ws = [...said].map((w, i) => ({ word: w, start: i * 0.25, end: i * 0.25 + 0.25 }));
  const got = whisperCues({ segments: [{ start: 0, end: 5, text: "x", words: ws.slice(0, 20) }, { start: 5, end: 13, text: "y", words: ws.slice(20) }] }, 18).map((c) => c[2]);
  assert.equal(got[0], "在我們鎖定了調理氣血這個重要的健康需求之後,");
  assert.equal(got.join(""), said);
  const pause = [..."今天很高興來到這裡跟大家分享我的故事"].map((w, i) => ({ word: w, start: i * 0.2 + (i >= 9 ? 0.8 : 0), end: i * 0.2 + 0.2 + (i >= 9 ? 0.8 : 0) }));
  assert.deepEqual(whisperCues({ segments: [{ start: 0, end: 5, text: "z", words: pause }] }, 12).map((c) => c[2]), ["今天很高興來到這裡", "跟大家分享我的故事"]);
  assert.deepEqual(whisperCues({ segments: [{ start: 1.234, end: 3, text: " 你好 " }] }), [[1.23, 3, "你好"]]);
  assert.deepEqual(whisperCues({ text: "沒有時間軸" }), []);
});
test("AI 自己編的字拿掉：重複句、沒人講話、照抄提示、片尾字幕", () => {
  const out = { text: "原本", segments: [{ text: "我覺得最重要的是，因為在這裡真的可以看到。" }, { text: "我覺得最重要的是，因為在這裡真的可以看到。" }, { text: "其實我們是一個人的", no_speech_prob: 0.9, avg_logprob: -1.2 }, { text: "以下是台灣繁體中文的逐字稿" }, { text: "字幕由Amara.org社區提供" }, { text: "所以大家剛剛都有聽到，人生沒有如果。" }] };
  const r = dropWhisperHallucinations(out, "以下是台灣繁體中文的逐字稿，請使用繁體中文與全形標點。");
  assert.equal(r.segments.length, 2);
  assert.equal(r.text, "我覺得最重要的是，因為在這裡真的可以看到。所以大家剛剛都有聽到，人生沒有如果。");
  const clean = { text: "好", segments: [{ text: "好的我們開始" }] };
  assert.equal(dropWhisperHallucinations(clean), clean);
  assert.equal(whisperGuardOpts("@cf/openai/whisper-large-v3-turbo")["vad_filter"], true);
  assert.deepEqual(whisperGuardOpts("@cf/openai/whisper"), {});
});

test("換成正確寫法：本來就對的不重複換、英文要整個字、一個字的不收", () => {
  const fix = makeFixer([{ term: "紐崔萊", wrongs: ["紐崔", "牛翠萊", "紐"] }, { term: "益之源", wrongs: ["易之源"] }, { term: "XS", wrongs: ["ex s"] }, { term: "Omega-3", wrongs: ["omega 3", "歐米茄三"] }]);
  assert.equal(fix("今天介紹牛翠萊和易之源淨水器"), "今天介紹紐崔萊和益之源淨水器");
  assert.equal(fix("紐崔萊的紐崔產品"), "紐崔萊的紐崔萊產品");
  assert.equal(fix("補充 omega 3 和歐米茄三"), "補充 Omega-3 和Omega-3");
  assert.equal(fix("complex sample"), "complex sample");
  assert.equal(fix("紐約"), "紐約");
});
test("詞庫輸入：頓號逗號換行都能拆；整批貼上一行一個；給 AI 的提示有長度上限", () => {
  assert.deepEqual(splitWrongs("甲乙、丙丁,戊己\n甲乙"), ["甲乙", "丙丁", "戊己"]);
  assert.deepEqual(parseWordLines("紐崔萊=牛翠萊、紐翠萊\n益之源\n紐崔萊＝紐催萊"), [{ term: "紐崔萊", wrongs: ["牛翠萊", "紐翠萊", "紐催萊"] }, { term: "益之源", wrongs: [] }]);
  assert.equal(hintOf([{ term: "甲".repeat(100), hint: true }, { term: "不提示", hint: false }, { term: "乙".repeat(100), hint: true }], "", 180), "甲".repeat(100));
  assert.equal(hintOf([{ term: "紐崔萊", hint: true }], "安麗、紐崔萊、OPP"), "紐崔萊、安麗、OPP");
});
test("改錯字只看有改到的地方；AI 說的詞要對得上才收", () => {
  const long = "一".repeat(200);
  assert.deepEqual(changedPart(`${long}今天介紹牛翠萊的產品${long}`, `${long}今天介紹紐崔萊的產品${long}`, 4), { before: "今天介紹牛翠萊的產品", after: "今天介紹紐崔萊的產品" });
  assert.deepEqual(changedPart("一樣", "一樣"), { before: "", after: "" });
  const [before, after] = ["今天介紹牛翠萊，王立凱說在試試看，在來一次", "今天介紹紐崔萊，王示範說再試試看，再來一次。在家也可以"];
  const said = [{ wrong: "牛翠萊", right: "紐崔萊", kind: "brand" }, { wrong: "王立凱", right: "王示範", kind: "person" }, { wrong: "在", right: "再", kind: "other" }, { wrong: "安麗", right: "安利", kind: "brand" }, { wrong: "在來", right: "再來", kind: "亂寫" }];
  assert.deepEqual(termsFrom(said, before, after), [{ wrong: "牛翠萊", right: "紐崔萊", kind: "brand" }, { wrong: "王立凱", right: "王示範", kind: "person" }, { wrong: "在來", right: "再來", kind: "other" }]);
  assert.deepEqual(termsFrom("沒有", before, after), []);
  assert.equal(termsFrom([{ wrong: "紐崔", right: "紐崔萊" }], "紐崔很好", "紐崔萊很好").length, 1);
});

test("簡體的句子轉繁體，本來就是繁體的一個字都不動", async () => {
  const f = await traditional();
  assert.equal(f("因为在上上次维德老师曾经提醒过"), "因為在上上次維德老師曾經提醒過");
  for (const s of ["皇后鎮三公里外的台中，只有幾個人", "昨天在一連串的會議當中,我們不只在台北總部", "他只想吃乾麵，不吃泡麵", "范老師的影片，大家了解一下"]) assert.equal(f(s), s);
});
test("校稿的回答：編號對得上、長度合理才收；整句換掉、貼錯格、一次刪太多都不收", () => {
  const lines = ["靈芝的精華就在包子份", "大家好", "請訂閱我的頻道", "謝謝大家"];
  assert.deepEqual([...parseFixes("1|靈芝的精華就在孢子粉\n3|\n2|大家好，今天我要跟各位分享非常非常多的內容，請大家準備好筆記\n99|亂寫\n說明文字", lines)], [[0, "靈芝的精華就在孢子粉"], [2, ""]]);
  assert.equal(parseFixes("1|還有家潔系列,", ["還有營養品牙膏、墨浴乳、"]).size, 0);
  assert.equal(parseFixes("1|而且百分之百 滿意保證", ["而且百分之外 買育保證"]).size, 1);
  assert.equal(parseFixes("2|走進教室結合系統\n3|那也上了白金", ["過去我就是素人", "那如何呢", "走進教室結合系統B", "那也上了白季"]).size, 0);
  const many = Array.from({ length: 10 }, (_, i) => `第${i}句話`);
  assert.equal(parseFixes(many.map((_, i) => `${i + 1}|`).join("\n"), many).size, 0);
});

test("給人讀的段落：停頓、夠長又講完、每一分鐘都換段；字幕不顯示句尾的逗號", () => {
  const l = (from: number, t: string, part = 0): SpeechLine => [from, from + 2, t, part];
  const p = speechParagraphs([l(0, "大家好，"), l(2, "我是林示範。"), l(60, "第二分鐘", 1), l(62, "很".repeat(45), 1), l(70, "停了很久才說", 1)]);
  assert.deepEqual(p.map((x) => x.length), [2, 2, 1]);
  assert.equal(speechText(p[0]!), "大家好，我是林示範。");
  assert.equal(speechText([l(0, "Hello"), l(2, "world")]), "Hello world");
  assert.equal(cueText("我們就去找，"), "我們就去找");
});
