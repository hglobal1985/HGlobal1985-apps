/** 後台「上台的人」：分類、找人、合併時先列誰。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { SpeakerRow } from "@shared/people.ts";
import { alike, countText, linkText, looksOf, pick, splitNames, whyNot } from "../src/features/admin/speakers/say.ts";

const member = (id: string, name: string) => ({ id, code: "TW1234567", name, avatar: null, rankName: "白金", registered: true, center: "示範中心" });
const row = (id: string, name: string, more: Partial<SpeakerRow> = {}): SpeakerRow => ({
  id, name, others: [], path: `/person/${id}`, member: null, book: false, pic: "/a.jpg", photos: 1, lessons: 3, last: "2026-11-03", rank: "", title: "", askOff: false, ...more,
});
const all = [row("1", "林示範", { member: member("m1", "林示範") }), row("2", "林示範夫婦", { lessons: 1 }), row("3", "王老師", { others: ["王大明"], pic: null, photos: 0 }), row("4", "陳範例", { lessons: 0, last: null, book: true })];

test("分類的數字和清單對得起來；名字、其他寫法、會員代碼都找得到", () => {
  assert.deepEqual(looksOf(all).map((l) => [l.label, l.count]), [["全部", 4], ["還沒認會員", 3], ["認過了", 1], ["沒有照片", 1], ["沒有教材", 1]]);
  for (const l of looksOf(all)) assert.equal(pick(all, l.key, "").length, l.count);
  assert.deepEqual(pick(all, "all", "大明").map((x) => x.id), ["3"]);
  assert.deepEqual(pick(all, "all", "tw1234").map((x) => x.id), ["1"]);
  assert.deepEqual(pick(all, "free", "林").map((x) => x.id), ["2"]);
});
test("每一列寫的字", () => {
  assert.equal(linkText(all[0]!), "會員・白金・示範中心");
  assert.equal(linkText(row("9", "小林", { member: member("m1", "林示範") })), "會員・林示範・白金・示範中心");
  assert.equal(linkText(all[2]!), "還沒認是哪一位會員");
  assert.equal(linkText(all[3]!), "人名簿上有，還沒加入");
  assert.equal(countText(all[0]!), "分享 3 次・最近 2026/11/03・照片 1 張");
  assert.equal(countText(all[3]!), "沒有教材・照片 1 張");
});
test("合併：名字像的排前面、自己不列；兩位認成不同會員的不能合", () => {
  assert.deepEqual(alike(all[0]!, all).map((x) => x.id), ["2"]);
  assert.deepEqual(alike(all[2]!, all), []);
  assert.equal(whyNot(all[0]!, all[1]!), undefined);
  assert.match(whyNot(all[0]!, row("5", "別人", { member: member("m2", "別人") }))!, /先解除/);
  assert.deepEqual(splitNames("小明、 明哥，小明\n王老師 "), ["小明", "明哥", "王老師"]);
});
