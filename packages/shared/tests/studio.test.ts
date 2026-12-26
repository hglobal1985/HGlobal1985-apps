/** 編輯用的「改了什麼、怎麼合、怎麼還原」。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { FULL, type StudioDoc, apply, blankBlock, blankDoc, blankLesson, checkDoc, describe, diff, groupsOf, invert, merge, mergeIds, minutesOf, orderOf, same, tidyMarks, tidyOrder } from "../src/index.ts";

const base = (): StudioDoc => ({
  ...blankDoc({ title: "夜間培訓", cats: ["培訓"], starts: "2026-12-01" }),
  blocks: { b1: blankBlock("b1", { title: "第一天" }), b2: blankBlock("b2", { title: "第二天" }) },
  lessons: Object.fromEntries(["l0", "l1", "l2", "l3", "l9"].map((id) => [id, blankLesson(id, { title: `教材 ${id}` })])),
  order: ["l0", "#b1", "l1", "l2", "#b2", "l3", `#${FULL}`, "l9"],
});
const set = (d: StudioDoc, id: string, more: object): StudioDoc => ({ ...d, lessons: { ...d.lessons, [id]: { ...d.lessons[id]!, ...more } } });

test("改了什麼：只記有變的；倒過來就回到原樣", () => {
  const a = base();
  const b = set({ ...a, course: { ...a.course, title: "晚間培訓" } }, "l1", { title: "新標題" });
  const e = diff(a, b);
  assert.deepEqual(Object.keys(e).sort(), ["c.title", "l:l1.title"]);
  assert.ok(same(apply(a, e), b));
  assert.ok(same(apply(b, invert(e)), a));
});
test("新增、刪除、搬移都能復原", () => {
  const a = base();
  const { l2: _, ...rest } = a.lessons;
  const b: StudioDoc = { ...a, lessons: { ...rest, lx: blankLesson("lx", { title: "新的" }) }, order: ["lx", "l0", "#b2", "l3", "#b1", "l1", `#${FULL}`, "l9"] };
  const e = diff(a, b);
  assert.ok(same(apply(a, e), b));
  assert.ok(same(apply(b, invert(e)), a));
});
test("兩個人改不同的地方：自動合在一起", () => {
  const a = base();
  const mine = diff(a, set({ ...a, course: { ...a.course, cats: ["培訓", "領導"] } }, "l1", { title: "我改的" }));
  const theirs = set({ ...a, course: { ...a.course, cats: ["培訓", "激勵"], location: "台中" } }, "l1", { on: "2026-12-02" });
  const { doc, clashes } = merge(theirs, mine);
  assert.equal(clashes.length, 0);
  assert.deepEqual(doc.course.cats, ["培訓", "領導", "激勵"]);
  assert.equal(doc.course.location, "台中");
  assert.equal(doc.lessons.l1!.title, "我改的");
  assert.equal(doc.lessons.l1!.on, "2026-12-02");
});
test("改到同一項：先問人；選「用我的」才蓋過去", () => {
  const a = base();
  const mine = diff(a, set(a, "l1", { title: "我改的" }));
  const cur = set(a, "l1", { title: "他改的" });
  const r = merge(cur, mine);
  assert.deepEqual(r.clashes.map((x) => [x.path, x.label, x.mine, x.theirs]), [["l:l1.title", "標題", "我改的", "他改的"]]);
  assert.equal(r.doc.lessons.l1!.title, "他改的");
  assert.equal(merge(cur, mine, new Set(["l:l1.title"])).doc.lessons.l1!.title, "我改的");
  // 兩個人剛好改成一樣的，不用問。
  assert.equal(merge(set(a, "l1", { title: "我改的" }), mine).clashes.length, 0);
});
test("我刪的教材剛被別人改過、我改的教材剛被別人刪掉：都要說清楚", () => {
  const a = base();
  const { l1: _, ...rest } = a.lessons;
  const cut = diff(a, { ...a, lessons: rest, order: a.order.filter((x) => x !== "l1") });
  assert.deepEqual(merge(set(a, "l1", { title: "他改的" }), cut).clashes.map((x) => [x.path, x.gone]), [["l:l1", false]]);
  const edit = diff(a, set(a, "l1", { title: "我改的" }));
  const gone = { ...a, lessons: rest, order: a.order.filter((x) => x !== "l1") };
  assert.deepEqual(merge(gone, edit).clashes.map((x) => [x.path, x.gone]), [["l:l1.title", true]]);
  assert.equal(merge(gone, edit, new Set(["l:l1.title"])).clashes.length, 0);
});
test("同一次修改送兩次（斷線重送）：不會變兩份、也不會問人", () => {
  const a = base();
  const b = { ...set(a, "l1", { title: "我改的" }), order: ["lx", ...a.order] };
  b.lessons = { ...b.lessons, lx: blankLesson("lx", { title: "新的" }) };
  const e = diff(a, b);
  const once = merge(a, e).doc;
  const twice = merge(once, e);
  assert.equal(twice.clashes.length, 0);
  assert.ok(same(twice.doc, once));
});
test("附件：各加各的合得起來，改到同一個才問", () => {
  const f = (id: string, name: string) => ({ id, main: false, name, kind: "link" as const, type: "link", key: null, hash: null, url: "https://a.test/x", size: 0, mime: "" });
  const a = set(base(), "l1", { files: [f("f1", "講義")] });
  const mine = diff(a, set(a, "l1", { files: [f("f1", "講義"), f("f2", "我加的")] }));
  const r = merge(set(a, "l1", { files: [f("f1", "新講義"), f("f3", "他加的")] }), mine);
  assert.equal(r.clashes.length, 0);
  assert.deepEqual(r.doc.lessons.l1!.files.map((x) => x.name).sort(), ["他加的", "我加的", "新講義"].sort());
  const same2 = diff(a, set(a, "l1", { files: [f("f1", "我改的")] }));
  assert.equal(merge(set(a, "l1", { files: [f("f1", "他改的")] }), same2).clashes.length, 1);
});
test("順序：我只加一筆、別人重新排過 → 照別人的順序，我的放在該在的位置", () => {
  assert.deepEqual(mergeIds(["a", "b", "c"], ["x", "a", "b", "c"], ["c", "b", "a"]), ["x", "c", "b", "a"]);
  assert.deepEqual(mergeIds(["a", "b", "c"], ["a", "b", "x", "c"], ["c", "b", "a"]), ["c", "b", "x", "a"]);
});
test("順序：我重新排過、別人加了一筆刪了一筆 → 照我的順序，他加的不會不見", () => {
  assert.deepEqual(mergeIds(["a", "b", "c"], ["c", "b", "a"], ["a", "y", "c"]), ["c", "a", "y"]);
});
test("順序：漏掉的補回來、重複的拿掉、完整版影片永遠最後", () => {
  const a = base();
  assert.deepEqual(tidyOrder({ ...a, order: ["#b1", "l1", "l1", `#${FULL}`, "l9", "#b2", "l3", "壞的"] }), ["l0", "l2", "#b1", "l1", "#b2", "l3", `#${FULL}`, "l9"]);
  assert.deepEqual(orderOf(groupsOf(a.order)), a.order);
  assert.deepEqual(groupsOf(a.order).map((g) => g.block), ["", "b1", "b2", FULL]);
});
test("檢查：缺名稱、時間顛倒、早鳥價太貴、2 月 30 日", () => {
  const a = set({ ...base(), course: { ...base().course, title: " ", price: 1000, early: { price: 2000, until: "2026-02-30" }, starts: "2026-12-05", ends: "2026-12-01" } }, "l1", { start: 100, end: 50, title: "" });
  const texts = checkDoc(a).map((x) => x.text);
  for (const t of ["請輸入名稱", "早鳥價要比原價低", "請選早鳥價到哪一天為止", "結束日期不可以早於開始日期", "請輸入教材標題", "結束時間必須晚於開始時間"]) assert.ok(texts.includes(t), t);
  assert.equal(checkDoc(base()).length, 0);
});
test("主講只有一位、同一筆不能又是主題又是總結；留這次剛勾的", () => {
  const a = set(set(base(), "l1", { isLead: true, isTopic: true }), "l3", { isLead: true });
  const b = tidyMarks(set(a, "l1", { isLead: true, isTopic: true, isSummary: true }), (p) => p === "l:l3.isLead" || p === "l:l1.isSummary");
  assert.equal(b.lessons.l3!.isLead, true);
  assert.equal(b.lessons.l1!.isLead, false);
  assert.deepEqual([b.lessons.l1!.isTopic, b.lessons.l1!.isSummary], [false, true]);
});
test("長度：有起訖照起訖算，不知道影片多長就照填的", () => {
  assert.equal(minutesOf({ media: "yt:a", start: 30, end: 100, minutes: 0 }, 0), 2);
  assert.equal(minutesOf({ media: "yt:a", start: null, end: null, minutes: 0 }, 61), 2);
  assert.equal(minutesOf({ media: "yt:a", start: null, end: null, minutes: 7 }, 0), 7);
  assert.equal(minutesOf({ media: null, start: null, end: null, minutes: 0 }, 0), 0);
});
test("改了什麼：寫成人看得懂的字", () => {
  const a = base();
  const { l2: _, ...rest } = a.lessons;
  const b = set({ ...a, course: { ...a.course, title: "晚間培訓", price: 500 }, lessons: { ...rest, lx: blankLesson("lx", { title: "新的" }) }, order: ["lx", ...a.order.filter((x) => x !== "l2")] }, "l1", { title: "新標題", people: [{ id: "", name: "王範例", role: "speaker", rank: "", title: "", face: false }] });
  assert.deepEqual(describe(diff(a, b), a), ["名稱：夜間培訓 → 晚間培訓", "費用：0 → 500", "新增教材「新的」", "刪除教材「教材 l2」", "「教材 l1」標題：教材 l1 → 新標題；分享人：（空白） → 王範例"]);
  assert.deepEqual(describe(diff(a, { ...a, order: ["#b1", "l1", "l2", "l0", "#b2", "l3", `#${FULL}`, "l9"] }), a), ["調整順序"]);
});
