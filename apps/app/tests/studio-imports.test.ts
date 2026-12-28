/** 整份清單倒進卡裡：哪些真的會加、放在哪一區、發布之後要不要設自動檢查。 */
import assert from "node:assert/strict";
import test from "node:test";
import type { FoundItem, FoundList } from "@shared/imports.ts";
import { refsIn } from "@shared/imports.ts";
import { blankBlock, blankDoc, blankLesson, groupsOf, type StudioDoc } from "@shared/studio.ts";
import { pickOf, planOf, pour, reread, toAdd, withPick } from "@/features/studio/imports/pour.ts";

const item = (n: number, more: Partial<FoundItem> = {}): FoundItem => ({
  ref: `yt:video${n}`, title: `第 ${n} 集`, on: `2026-0${n}-01`, file: null, people: [], same: "", have: false, gone: false,
  media: { id: `yt:video${n}`, type: "youtube", ref: `video${n}`, seconds: 600, ratio: 1.78, title: `第 ${n} 集`, poster: null, hls: null, dead: "" }, ...more,
});
const list = (items: FoundItem[], kind: FoundList["kind"] = "list"): FoundList => ({ kind, ref: "PL1", url: "https://www.youtube.com/playlist?list=PL1", name: "示範清單", items, note: "" });
const base = (): StudioDoc => {
  const d = blankDoc();
  return { ...d, blocks: { b1: blankBlock("b1", { title: "十二月" }) }, lessons: { l1: blankLesson("l1", { title: "舊的", media: "yt:video1", on: "2026-01-01" }) }, order: ["#b1", "l1"] };
};
const titles = (d: StudioDoc) => groupsOf(d.order).map((g) => [g.block, ...g.lessons.map((id) => d.lessons[id]!.title)]);

test("整份倒進指定的區塊：已經有的不重複加、刪掉過的預設不勾、新的照日期排", () => {
  const plan = planOf(list([item(1), item(2), item(3, { gone: true }), item(4)]));
  assert.deepEqual([...plan.off], ["yt:video3"]);
  const doc = base();
  assert.deepEqual(toAdd(plan, refsIn(doc)).map((x) => x.ref), ["yt:video2", "yt:video4"]);
  const got = pour(doc, { lessons: [], media: [], lists: [plan] }, "b1");
  assert.deepEqual(titles(got.doc), [["" ], ["b1", "第 4 集", "第 2 集", "舊的"]]);
  assert.equal(got.added.length, 2);
  const [after] = got.after;
  assert.deepEqual([after!.block, after!.every, after!.skip, after!.lessons.length], ["b1", 7, ["yt:video3"], 2]);
});
test("只加這一次的不設自動檢查；單筆和整份可以一起加", () => {
  const plan = { ...planOf(list([item(2)])), every: 0 };
  const got = pour(base(), { lessons: [blankLesson("x1", { title: "單獨的" })], media: [], lists: [plan] }, "b1", "end");
  assert.deepEqual(got.after, []);
  assert.deepEqual(titles(got.doc)[1], ["b1", "第 2 集", "舊的", "單獨的"]);
});
test("還不知道要加進哪張卡時，照伺服器說的「已經有了」算", () => {
  const plan = planOf(list([item(1, { have: true }), item(2)]));
  assert.equal(toAdd(plan, null).length, 1);
  assert.equal(toAdd({ ...plan, rule: { ...plan.rule, only: ["第 9"] } }, null).length, 0);
});
test("檔案類型一定存成清單：再讀一次多出來的圖片不會自己加", () => {
  const f = (n: number, what: FoundItem["what"]) => item(n, { ref: `drive:f${n}`, media: null, what });
  const found = list([f(1, "ppt"), f(2, "pdf")], "drive");
  const plan = planOf(found);
  assert.deepEqual(plan.rule.types, ["ppt", "pdf"]);
  const again = reread(plan, { ...found, items: [...found.items, f(3, "image"), f(4, "pdf")] });
  assert.deepEqual(toAdd(again, null).map((x) => x.ref), ["drive:f1", "drive:f2", "drive:f4"]);
  assert.deepEqual(reread(planOf({ ...found, items: [] }), found).rule.types, ["ppt", "pdf"], "第一次什麼都沒讀到：照再讀到的");
  assert.deepEqual(planOf(list([item(1)])).rule.types, [], "影片清單沒有檔案類型");
});
test("雲端資料夾：整個資料夾不要的記在規則裡、單獨不要的檔案記在這一次；再讀一次，選好的照舊", () => {
  const at = (n: number, ...path: string[]) => item(n, { at: path });
  const found = { ...list([at(1, "."), at(2, "dirAAAAA"), at(3, "dirAAAAA")], "drive"), dirs: [] };
  const plan = withPick(planOf(found), { skip: ["dirAAAAA"], off: new Set() });
  assert.deepEqual(toAdd(plan, null).map((x) => x.ref), ["yt:video1"]);
  const again = reread(plan, { ...found, items: [...found.items, at(4, "dirAAAAA"), at(5, "dirBBBBB")] });
  assert.deepEqual(toAdd(again, null).map((x) => x.ref), ["yt:video1", "yt:video5"]);
  assert.equal("skipDirs" in JSON.parse(JSON.stringify(withPick(plan, { ...pickOf(plan), skip: [] }).rule)), false);
  assert.deepEqual(pour(base(), { lessons: [], media: [], lists: [again] }, "b1").after[0]!.rule.skipDirs, ["dirAAAAA"]);
});
