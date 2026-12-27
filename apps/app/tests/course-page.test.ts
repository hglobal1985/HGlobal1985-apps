/** 課程頁清單上的字：上台者、分塊、要展開哪一塊、小字、日期。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { blockNote, blocksOf, hasTurns, NO_PICK, noteOf, onlyIn, openAtFirst, pickRows, speakersOf } from "@shared/watch/steps.ts";
import { whenLine } from "@shared/watch/when.ts";
import type { CoursePage, PageLesson, PagePerson } from "@shared/watch/course.ts";

const who = (id: string, name: string, rank = "", title = "", role = "speaker") => ({ id, name, rank, title, role }) as PageLesson["people"][number];
const lesson = (id: string, x: Partial<PageLesson> = {}): PageLesson =>
  ({ id, play: `p-${id}`, title: id, people: [], media: "youtube", seconds: 600, files: [], marks: { lead: false, topic: false, summary: false, full: false, short: false }, gate: { see: true, open: true, why: null, text: "" }, likes: 0, liked: false, comments: 0, my: null, on: null, ...x }) as PageLesson;

test("上台者：名字、獎銜、傳統職業；夫妻合成一行；主持人寫清楚", () => {
  const people = new Map<string, PagePerson>([["a", { spouse: "b" } as PagePerson], ["b", { spouse: "a" } as PagePerson]]);
  assert.equal(speakersOf([who("a", "林示範", "鑽石"), who("b", "王範例", "鑽石")], people), "林示範♥王範例・鑽石");
  assert.equal(speakersOf([who("a", "林示範", "鑽石", "創辦人"), who("c", "陳測試", "", "", "host")], people), "林示範・鑽石・創辦人、主持 陳測試");
  assert.equal(speakersOf([], people), "");
});
test("分塊：完整版影片排最後；很多堂時只展開現在這一筆的那一塊", () => {
  const all = Array.from({ length: 20 }, (_, i) => lesson(`l${i}`));
  const page = {
    lessons: [...all, lesson("whole", { seconds: 7200 })], full: ["whole"],
    blocks: [{ id: "x", no: 1, title: "上集", seconds: 6000, from: null, lessons: all.slice(0, 10).map((l) => l.id) }, { id: "y", no: 2, title: "下集", seconds: 6000, from: null, lessons: all.slice(10).map((l) => l.id) }],
  } as unknown as CoursePage;
  const blocks = blocksOf(page);
  assert.deepEqual(blocks.map((b) => [b.title, b.rows.length]), [["上集", 10], ["下集", 10], ["完整版", 1]]);
  assert.deepEqual([...openAtFirst(blocks, "l12", null)], ["y"]);
  assert.deepEqual([...openAtFirst(blocks, "l12", "1")], ["x", "y"], "網址指定的那一塊也要展開");
  assert.equal(blockNote(blocks[0]!), "10 堂・100 分鐘");
});
test("教材列的小字", () => {
  assert.equal(noteOf(lesson("a", { my: { pct: 62, pos: 10, done: false }, seconds: 6660 })), "看到 62%・111 分鐘");
  assert.equal(noteOf(lesson("a", { my: { pct: 10, pos: 10, done: false } }), { pct: 30 }), "看到 30%・10 分鐘", "正在看的要跟著變");
  assert.equal(noteOf(lesson("a", { media: null, seconds: 0, files: [{ id: "f", name: "講義", kind: "file", type: "ppt", size: 12_582_912 }] })), "PowerPoint・12.0 MB");
});
test("時間地點寫成一行", () => {
  assert.equal(whenLine({ starts: null, ends: null, location: "", online: false }), "");
  assert.equal(whenLine({ starts: "2026-10-12", ends: "2026-10-13", location: "中正中心", online: false }), "2026年10月12日～2026年10月13日・中正中心");
  assert.equal(whenLine({ starts: "2026-10-12T11:00:00Z", ends: "2026-10-12T13:00:00Z", location: "", online: true }), "2026年10月12日 19:00～21:00・線上");
});

test("獎銜寫簡稱、傳統職業照原文；傳統職業有好幾個時輪流", () => {
  const list = [who("a", "林示範", "全球獎銜創辦人執行專才鑽石", "示範系統創辦人、會長")];
  assert.equal(hasTurns(list), true);
  assert.equal(speakersOf(list, new Map()), "林示範・GAR F.EDC・示範系統創辦人");
  assert.equal(speakersOf(list, new Map(), 1), "林示範・GAR F.EDC・會長");
  assert.equal(speakersOf(list, new Map(), 2), "林示範・GAR F.EDC・示範系統創辦人");
});
test("找教材：打字、只看某一位、排序；都沒動就照平常分區塊", () => {
  const rows = [lesson("新人第一步", { on: "2026-01-02", likes: 1, people: [who("a", "林示範")], my: { pct: 100, pos: null, done: true } }), lesson("夢想", { on: "2026-03-02", likes: 9, people: [who("b", "王範例")] }), lesson("團隊", { on: null, likes: 3 })];
  const blocks = [{ id: "x", no: 1, title: "上集", seconds: 0, from: null, lessons: [], rows }];
  const ids = (p: Partial<typeof NO_PICK>) => pickRows(blocks, { ...NO_PICK, ...p })?.map((l) => l.id);
  assert.equal(ids({}), undefined);
  assert.deepEqual(ids({ q: "王 夢" }), ["夢想"], "兩個字都要有");
  assert.deepEqual(ids({ who: "a" }), ["新人第一步"]);
  assert.deepEqual(ids({ sort: "new" }), ["夢想", "新人第一步", "團隊"]);
  assert.deepEqual(ids({ sort: "old" }), ["新人第一步", "夢想", "團隊"], "沒有日期的排最後");
  assert.deepEqual(ids({ sort: "rest" }), ["夢想", "團隊", "新人第一步"]);
  assert.deepEqual(ids({ sort: "like", q: "上集" }), ["夢想", "團隊", "新人第一步"], "區塊名稱也找得到");
});
test("只看某一種：這門課有的才列出來，全部都是同一種的不列", () => {
  const rows = [lesson("甲", { marks: { ...lesson("甲").marks, topic: true } }), lesson("乙", { marks: { ...lesson("乙").marks, short: true } })];
  assert.deepEqual(onlyIn(rows), ["topic", "short"]);
  assert.deepEqual(onlyIn(rows.slice(0, 1)), []);
  assert.deepEqual(pickRows([{ id: "x", no: 1, title: "", seconds: 0, from: null, lessons: [], rows }], { ...NO_PICK, only: "short" })?.map((l) => l.id), ["乙"]);
});
