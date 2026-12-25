import assert from "node:assert/strict";
import { test } from "node:test";
import { cardTitle, centerText, cleanShare, DEFAULT_SHARE, lessonLine, recipePath, recipeText, reelText, shareKind, shareLead, shareLength, shareText } from "../src/share.ts";

const S = DEFAULT_SHARE;
const url = "https://learn.test/013/5?3";
test("分享文字：第一行、按此開啟、網址；沒有的略過、重複的只寫一次", () => {
  assert.equal(shareText(S, url, ["示範系列", "示範課程", "", "示範課程"]), `示範系列 - 示範課程\n\n按此開啟 👉\n${url}`);
  assert.equal(shareText(S, url), `寰宇行動大學\n\n按此開啟 👉\n${url}`);
});
test("前面寫是什麼、多長：影片 15 分鐘以下算短片", () => {
  assert.equal(shareLead(S, { kind: "video", seconds: 240 }), "短片4分鐘 🎞️ ");
  assert.equal(shareLead(S, { kind: "video", seconds: 15 * 60 + 59 }), "短片15分鐘 🎞️ ");
  assert.equal(shareLead(S, { kind: "video", seconds: 16 * 60 }), "影片16分鐘 🎬 ");
  assert.equal(shareLead(S, { kind: "audio", seconds: 3900 }), "音檔1小時5分 🎧 ");
  assert.equal(shareLead(S, { kind: "slides", pages: 12 }), "簡報12頁 📊 ");
  assert.equal(shareLead(S, { kind: "file" }), "檔案 🗃️ ");
  assert.equal(shareLead({ ...S, typeLead: false }, { kind: "file" }), "");
  assert.equal(shareLength(20), "1分鐘");
  assert.equal(shareLength(7200), "2小時");
});
test("檔案是哪一種", () => {
  assert.deepEqual(["a.pptx", "a.txt", "a.HEIC", "a.mov", "a.m4a", "a.pdf"].map((x) => shareKind(x)), ["slides", "article", "photo", "video", "audio", "file"]);
  assert.deepEqual(["https://docs.google.com/presentation/d/1", "https://www.canva.com/x", "https://example.com"].map((x) => shareKind(x, true)), ["slides", "slides", "link"]);
});
test("教材的標題：課程 – 教材 – 上台者獎銜", () => {
  assert.equal(lessonLine("課程", "教材", [{ name: "林示範", rank: "白金" }, { name: "陳示範", rank: null }]), "課程 – 教材 – 林示範白金、陳示範");
  assert.equal(lessonLine("課程", "", []), "課程");
});
test("短影音、中心、食譜", () => {
  assert.match(reelText(S, url, { seconds: 49.6, name: "x" }), /只有50秒/);
  assert.match(centerText(S, url, "示範中心"), /^示範中心活動EDM與課表\n/);
  assert.equal(recipePath(S, 7), "/icook/007");
  assert.equal(recipePath(S, 1234), "/icook/1234");
  assert.equal(recipeText(S, "https://x/icook/007", { title: "滷肉", body: "作法", by: "林示範", center: "示範中心" }), "滷肉\n\n作法\n\n更多食譜按這裡 👉 https://x/icook/007\n\n食譜上傳：林示範 示範中心");
});
test("預覽卡標題：名稱 | 寰宇行動大學 🎓，小圖示只出現一次", () => {
  assert.equal(cardTitle(S, "示範課程"), "示範課程 | 寰宇行動大學 🎓");
  assert.equal(cardTitle(S), "寰宇行動大學 🎓");
  assert.equal(cardTitle({ ...S, site: "寰宇行動大學" }, "甲"), "甲 | 寰宇行動大學 🎓");
});
test("後台送來亂寫的：不可以空白的用預設、超過的切掉、食譜開頭只收小寫英文", () => {
  const x = cleanShare({ line: " ", shortMax: 999, recipePrefix: "TW1", recipeAliases: ["cook", "icook", "A1", 3], types: { video: { label: "影音" } } });
  assert.equal(x.line, S.line);
  assert.equal(x.shortMax, 180);
  assert.equal(x.recipePrefix, "icook");
  assert.deepEqual(x.recipeAliases, ["cook"]);
  assert.deepEqual(x.types.video, { label: "影音", icon: "🎬" });
  assert.deepEqual(cleanShare(null), S);
});
