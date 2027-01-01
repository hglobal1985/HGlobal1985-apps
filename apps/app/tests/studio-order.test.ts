import assert from "node:assert/strict";
import { test } from "node:test";
import { addBlock, addLessons, blockIds, blockOf, copyLesson, dropAt, dropBlock, dropLessons, fulls, listed, lookGroups, moveTo, shownGroups, shownIn, shownTitle, slotsOf, sortBlocks, sortByDate, step } from "@/features/studio/order.ts";
import { blankBlock, blankDoc, blankLesson, type StudioDoc } from "@shared/studio.ts";

/** 「a #1 b c #2 d #full z」這樣寫就好。 */
function make(order: string, more: Partial<StudioDoc> = {}): StudioDoc {
  const ids = order.split(" ").filter(Boolean);
  const blocks = Object.fromEntries(ids.filter((x) => x.startsWith("#") && x !== "#full").map((x) => [x.slice(1), blankBlock(x.slice(1), { title: x.slice(1) })]));
  const lessons = Object.fromEntries(ids.filter((x) => !x.startsWith("#")).map((x) => [x, blankLesson(x, { title: x })]));
  return { ...blankDoc({ title: "課" }), blocks, lessons, order: ids, ...more };
}
const s = (o: string[] | null) => o?.join(" ") ?? null;
const L = (id: string) => ({ kind: "lesson" as const, id });
const B = (id: string) => ({ kind: "block" as const, id });
const A = (id: string) => ({ kind: "add" as const, id });

test("畫面上的每一列：區塊名稱、教材、最下面的＋；完整版影片和連過來的區塊沒有＋", () => {
  const d = make("#1 a #2 b #full z");
  d.blocks["2"]!.link = "other";
  assert.deepEqual(slotsOf(d).map((x) => `${x.kind[0]}:${x.id}`), ["b:1", "l:a", "a:1", "b:2", "l:b", "b:full", "l:z"]);
  assert.deepEqual(slotsOf(make("")).map((x) => x.kind), ["add"], "什麼都沒有也要有地方可以加");
  assert.deepEqual(slotsOf(make("a b")).map((x) => x.kind), ["lesson", "lesson", "add"]);
});
test("拖到別的教材前面、區塊的＋、區塊名稱上面、最後", () => {
  const d = make("#1 a b #2 c d");
  assert.equal(s(dropAt(d, "d", L("a"))), "#1 d a b #2 c");
  assert.equal(s(dropAt(d, "a", L("d"))), "#1 b #2 c a d");
  assert.equal(s(dropAt(d, "c", A("1"))), "#1 a b c #2 d");
  assert.equal(s(dropAt(d, "d", B("2"))), "#1 a b d #2 c", "區塊名稱前面＝上一區最後");
  assert.equal(s(dropAt(d, "a", null)), "#1 b #2 c d a");
  assert.equal(s(dropAt(d, "c", B("1"))), "#1 c a b #2 d", "最前面沒有東西就放進第一區最上面");
  assert.equal(s(dropAt(d, "a", L("b"))), "#1 a b #2 c d", "放回原位");
});
test("最前面本來就有沒分區塊的教材：可以拖到那裡", () => {
  const d = make("x #1 a");
  assert.equal(s(dropAt(d, "a", B("1"))), "x a #1");
  assert.equal(s(dropAt(d, "a", L("x"))), "a x #1");
});
test("不可以拖進連過來的區塊；拖到完整版影片那一區＝上一區最後；完整版影片自己不能拖", () => {
  const d = make("#1 a #2 #full z");
  d.blocks["2"]!.link = "other";
  assert.equal(dropAt(d, "a", null), null);
  const e = make("#1 a b #full z");
  assert.equal(s(dropAt(e, "a", L("z"))), "#1 b a #full z");
  assert.equal(s(dropAt(e, "a", null)), "#1 b a #full z");
  assert.equal(dropAt(e, "z", L("a")), null);
});
test("上移下移：到區塊的頭尾就換到隔壁，跳過連過來的區塊", () => {
  const d = make("#1 a b #2 #3 c");
  d.blocks["2"]!.link = "other";
  assert.equal(s(step(d, "b", -1)), "#1 b a #2 #3 c");
  assert.equal(s(step(d, "b", 1)), "#1 a #2 #3 b c");
  assert.equal(s(step(d, "c", -1)), "#1 a b c #2 #3");
  assert.equal(step(d, "a", -1), null);
  assert.equal(step(d, "c", 1), null);
  assert.equal(s(step(make("#1 a #2"), "a", 1)), "#1 #2 a");
});
test("好幾筆一起搬：保持原本先後，接在最後面", () => {
  const d = make("#1 a b c #2 d");
  assert.equal(s(moveTo(d, ["c", "a"], "2")), "#1 b #2 d a c");
  assert.equal(s(moveTo(d, ["c", "a"], "2", "top")), "#1 b #2 a c d");
});
test("新增放在那一區最上面；完整版影片那一區會自動出現、清空就消失", () => {
  const d = addLessons(make("#1 a"), [blankLesson("n1"), blankLesson("n2")], "1");
  assert.equal(s(d.order), "#1 n1 n2 a");
  const f = addLessons(d, [blankLesson("z")], "full");
  assert.equal(s(f.order), "#1 n1 n2 a #full z");
  assert.equal(s(dropLessons(f, ["z", "a"]).order), "#1 n1 n2");
  assert.deepEqual(listed(f), ["n1", "n2", "a"]);
});
test("複製一筆放在原本後面、標題加上（複製）、附件換新編號", () => {
  const d = make("#1 a b");
  d.lessons.a = { ...d.lessons.a!, isLead: true, files: [{ id: "f1", main: false, name: "講義", kind: "link", type: "link", key: null, hash: null, url: "https://a.b/c", size: 0, mime: "" }], sys: { play: "p1", still: null, stillSrc: null, aiSec: null, made: "", short: false } };
  const c = copyLesson(d, "a")!;
  assert.deepEqual(c.doc.order.map((x) => (x === c.id ? "新" : x)), ["#1", "a", "新", "b"]);
  const l = c.doc.lessons[c.id]!;
  assert.equal(l.title, "a（複製）");
  assert.equal(l.isLead, false);
  assert.equal(l.sys, undefined);
  assert.notEqual(l.files[0]!.id, "f1");
  assert.equal(copyLesson(make("#full z"), "z"), null);
});
test("區塊：新增在完整版影片上面、刪掉時教材可以先搬走或一起刪、重新排", () => {
  const d = make("x #1 a #2 b #full z");
  const n = addBlock(d, { title: "新的" });
  assert.deepEqual(blockIds(n.doc.order), ["1", "2", n.id]);
  assert.equal(n.doc.order.at(-2), "#full");
  assert.equal(s(dropBlock(d, "1", null).order), "x #2 b #full z");
  assert.equal(dropBlock(d, "1", null).lessons.a, undefined);
  const m = dropBlock(d, "1", "2");
  assert.equal(s(m.order), "x #2 b a #full z");
  assert.ok(m.lessons.a && !m.blocks["1"]);
  assert.equal(s(sortBlocks(d, ["2", "1"])), "x #2 b #1 a #full z");
  assert.equal(blockOf(d.order, "b"), "2");
});
test("照日期排：沒寫日期的用課程的日期，同一天保持原本先後", () => {
  const d = make("#1 a b c #2 e");
  d.course.starts = "2026-05-02";
  d.lessons.a!.on = "2026-05-01";
  d.lessons.c!.on = "2026-05-03";
  assert.equal(s(sortByDate(d, "new")), "#1 c b a #2 e");
  assert.equal(s(sortByDate(d, "old")), "#1 a b c #2 e");
});
test("標示「完整版」的和前台一樣集中在最後一塊，拖曳不會把它弄丟；標題跟著原本的區塊", () => {
  const d = make("p #1 a m b #2 c");
  for (const id of ["p", "m"]) d.lessons[id] = { ...d.lessons[id]!, fullMark: true };
  assert.deepEqual(shownGroups(d).map((g) => [g.block, ...g.lessons]), [[""], ["1", "a", "b"], ["2", "c"], ["full", "p", "m"]]);
  assert.deepEqual(slotsOf(d).map((x) => `${x.kind[0]}:${x.id}`), ["b:1", "l:a", "l:b", "a:1", "b:2", "l:c", "a:2", "b:full", "l:p", "l:m"], "最上面空出來就不放＋");
  assert.deepEqual([listed(d), fulls(d)], [["a", "b", "c"], ["p", "m"]]);
  assert.deepEqual([shownTitle(d, d.lessons.p!), shownTitle(d, d.lessons.m!), shownTitle(d, d.lessons.a!)], ["完整版", "1 完整版", "a"]);
  assert.equal(s(dropAt(d, "c", L("b"))), "p #1 a c b m #2");
  assert.equal(s(step(d, "a", 1)), "p #1 b a m #2 c", "下一格是完整版也只算一格");
  assert.equal(dropAt(d, "m", L("a")), null);
  assert.equal(s(dropAt(d, "a", L("p"))), "p #1 b m #2 c a");
});

test("編輯畫面的分頁和課程頁一樣：只放在附件的不在列表；空的區塊留著；上下移跳過這個分頁看不到的", () => {
  const d = make("#1 a v b #2 doc");
  Object.assign(d.lessons["a"]!, { media: "yt:a" });
  Object.assign(d.lessons["b"]!, { media: "yt:b" });
  Object.assign(d.lessons["v"]!, { media: "yt:v", asFile: true });
  Object.assign(d.lessons["doc"]!, { media: null, files: [{ id: "f", type: "pdf" }] });
  const list = (look: "list" | "grid" | "files") => lookGroups(d, look).filter((g) => g.block).map((g) => [g.block, g.all, ...g.lessons]);
  assert.deepEqual(list("list"), [["1", 3, "a", "b"], ["2", 1]]);
  assert.deepEqual(list("grid"), list("list"));
  assert.deepEqual(list("files"), [["1", 3, "v"], ["2", 1, "doc"]]);
  assert.equal(s(step(d, "b", -1, shownIn(d, "list"))), "#1 b a v #2 doc", "中間那一支在附件，不算一格");
  assert.equal(s(step(d, "a", 1, shownIn(d, "list"))), "#1 v b a #2 doc");
  assert.equal(s(step(d, "v", 1, shownIn(d, "files"))), "#1 a b #2 v doc");
});
