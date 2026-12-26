/** 後台「每一款 App」「會員資料的紀錄」頁上的字。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { badId, fromLines, grouped, guessId, guideText, isHttps, lineOf, pickedText } from "../src/features/admin/members/apps/say.ts";
import { byDay } from "../src/features/admin/members/changes/say.ts";

test("代號：從網址猜、不合規矩的說原因、重複的擋下來", () => {
  assert.equal(guessId("https://homework.hglobal1985.com/"), "homework");
  assert.equal(guessId("http://x"), "");
  assert.equal(badId("join", ["learn"]), "");
  assert.match(badId("learn", ["learn"]), /已經有/);
  for (const x of ["a", "9ab", "Ab", "有字"]) assert.match(badId(x, []), /英文/);
  assert.ok(isHttps("https://a.b/c") && !isHttps("http://a.b") && !isHttps("https://a b"));
});
test("一行一個的欄位、挑了哪幾項、說明文字", () => {
  assert.deepEqual(fromLines(" https://a \n\nhttps://b\nhttps://a"), ["https://a", "https://b"]);
  const all = ["一", "二（說明）", "三", "四", "五"].map((label, i) => ({ key: String(i), label, group: i < 2 ? "甲" : "乙" }));
  assert.equal(pickedText([], all), "還沒有選");
  assert.equal(pickedText(["0", "1"], all), "一、二");
  assert.equal(pickedText(["0", "1", "2", "3", "4"], all), "一、二、三等 5 項");
  assert.deepEqual(grouped(all).map((g) => [g.group, g.items.length]), [["甲", 2], ["乙", 3]]);
  assert.match(guideText({ id: "join", name: "點餐" }), /handoff\/join/);
  assert.equal(lineOf({ kind: "inside", members: 0, lastAt: null } as never), "還沒有會員用過");
});
test("紀錄照台灣的日期分段", () => {
  const list = [{ batch: "c", at: "2026-12-25T17:00:00Z" }, { batch: "b", at: "2026-12-25T16:10:00Z" }, { batch: "a", at: "2026-12-25T15:00:00Z" }];
  assert.deepEqual(byDay(list).map((x) => x.day ?? x.row!.batch), ["2026-12-26", "c", "b", "2026-12-25", "a"]);
});
