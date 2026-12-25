/** 匯入：名稱怎麼取、放在哪裡。例子都是杜杜龍實際用過的規則。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { blankRule, cleanRule, cnNumber, leadNumber, listLink, nameOf, namesOf, putInto, splitOf, wanted } from "../src/imports.ts";
import { blankBlock, blankDoc, blankLesson, type StudioDoc } from "../src/studio.ts";

const rule = (more = {}) => ({ ...blankRule(), ...more });
const doc = (order: string[], days: Record<string, string | null> = {}, blocks: Record<string, string> = {}, titles: Record<string, string> = {}): StudioDoc => ({
  ...blankDoc(), order,
  blocks: Object.fromEntries(Object.entries(blocks).map(([id, title]) => [id, blankBlock(id, { title })])),
  lessons: Object.fromEntries(order.filter((x) => !x.startsWith("#")).map((id) => [id, blankLesson(id, { title: titles[id] ?? id, on: days[id] ?? null })])),
});
const l = (id: string, on: string | null, title = id) => blankLesson(id, { title, on });

test("名稱：影片標題、上傳日期、自己訂的規則；標題寫的年月優先；沒有主持人就連括號一起省略", () => {
  const x = { title: "會長翡翠鑽石會議 2026年11月 主持：王示範", on: "2026-11-20" };
  assert.equal(nameOf(rule(), x), x.title);
  assert.equal(nameOf(rule({ name: "{上傳日期}" }), x), "2026年11月20日");
  assert.equal(nameOf(rule({ name: "{年}年{月}月（主持{主持}）" }), x), "2026年11月（主持王示範）");
  assert.equal(nameOf(rule({ name: "{年}年{月}月（主持{主持}）" }), { title: "會議", on: "2026-03-14" }), "2026年3月");
  assert.equal(nameOf(rule({ name: "{年}年{月}月{日}日 對焦" }), { title: "小線對焦", on: "2026-03-14" }), "2026年3月14日 對焦");
  // 標題寫 10 月、影片 11 月才上傳：不亂補「日」
  assert.equal(nameOf(rule({ name: "{年}年{月}月{日}日 對焦" }), { title: "2026年10月 小線對焦", on: "2026-11-02" }), "2026年10月 對焦");
  assert.equal(nameOf(rule({ drop: ["安麗價值系列｜"], digits: true }), { title: "安麗價值系列｜二十一：一場改變", on: null }), "21：一場改變");
  assert.equal(nameOf(rule({ digits: true }), { title: "一場夢", on: null }), "一場夢", "後面沒有分隔符號的不是編號");
  assert.equal(nameOf(rule({ name: "簡報{年}年{月}月 白金溝通會{括號}" }), { title: "202611 線上白金溝通會(淨熱組/公益)", on: "2026-11-05" }), "簡報2026年11月 白金溝通會（淨熱組/公益）");
  assert.equal(nameOf(rule({ drop: ["整個標題"] }), { title: "整個標題", on: null }), "整個標題", "全部被拿掉時留原本的，不會變成沒有名字");
});

test("名稱重複：加上（月/日）才分得出來；規則本來就寫到日的不加", () => {
  const items = [{ title: "a 2026年11月", on: "2026-11-03" }, { title: "b 2026年11月", on: "2026-11-20" }, { title: "c 2026年10月", on: "2026-10-01" }];
  assert.deepEqual(namesOf(rule({ name: "{年}年{月}月" }), items), ["2026年11月（11/3）", "2026年11月（11/20）", "2026年10月"]);
  assert.deepEqual(namesOf(rule({ name: "{年}年{月}月" }), [items[2]!], new Set(["2026年10月"])), ["2026年10月（10/1）"]);
  assert.deepEqual(namesOf(rule({ name: "{年}年{月}月{日}日" }), [items[0]!, items[0]!]), ["2026年11月3日", "2026年11月3日"]);
});

test("只加標題有這些字的；國字數字、開頭的數字；網址認得出是一整份", () => {
  assert.deepEqual(wanted([{ title: "總裁開講｜一" }, { title: "別的" }], ["總裁開講｜", "基石"]).length, 1);
  assert.deepEqual([cnNumber("二十一"), cnNumber("一百零五"), cnNumber("十"), cnNumber("a")], [21, 105, 10, null]);
  assert.deepEqual([leadNumber("12：開始"), leadNumber("第3集"), leadNumber("二、後來"), leadNumber("後來")], [12, 3, 2, null]);
  assert.deepEqual(listLink("https://www.youtube.com/playlist?list=PLdemo000001&si=x"), { kind: "list", ref: "PLdemo000001", url: "https://www.youtube.com/playlist?list=PLdemo000001" });
  assert.equal(listLink("https://drive.google.com/drive/folders/1bckEgllJGpG7NGSAVy?usp=sharing")!.kind, "drive");
  assert.equal(listLink("https://www.youtube.com/watch?v=abcdefghijk&list=PLdemo000001"), null, "清單裡的某一支影片，加那一支就好");
  assert.deepEqual(cleanRule({ name: "", only: ["a", "", 3], place: "亂寫", split: "month" }), { ...blankRule(), only: ["a"], split: "month" });
});

test("放進卡裡：照日期插進去，原本排好的順序不動；放最上面、最下面、照編號", () => {
  const d = doc(["a", "b", "c"], { a: "2026-12-01", b: "2026-10-01", c: "2026-08-01" });
  assert.deepEqual(putInto(d, [l("x", "2026-09-01"), l("y", "2026-12-20"), l("z", null)], rule(), "").order, ["y", "a", "b", "x", "c", "z"]);
  assert.deepEqual(putInto(doc(["b", "a"], { a: "2026-12-01", b: "2026-10-01" }), [l("x", "2026-11-01")], rule(), "").order, ["x", "b", "a"], "手動排過的不會被重排");
  assert.deepEqual(putInto(d, [l("x", "2026-01-01"), l("y", "2026-12-20")], rule({ place: "top" }), "").order, ["y", "x", "a", "b", "c"]);
  assert.deepEqual(putInto(d, [l("x", "2026-01-01"), l("y", "2026-12-20")], rule({ place: "end" }), "").order, ["a", "b", "c", "y", "x"]);
  const n = doc(["a", "b"], {}, {}, { a: "1：起點", b: "3：後來" });
  assert.deepEqual(putInto(n, [l("x", null, "2：中間"), l("y", null, "沒編號")], rule({ place: "number" }), "").order, ["a", "x", "b", "y"]);
});

test("放進卡裡：指定的區塊、照年份分、還沒有那一年就新增；完整版永遠最後；區塊刪掉了放在外面", () => {
  const d = doc(["#y26", "a", "#y24", "c", "#full", "f"], { a: "2026-05-01", c: "2024-05-01" }, { y26: "2026年", y24: "2024年" });
  assert.equal(splitOf(d), "year");
  const out = putInto(d, [l("x", "2026-09-01"), l("y", "2025-02-02"), l("z", "2023-01-01"), l("w", null)], rule(), "");
  const names = out.order.map((x) => (x.startsWith("#") ? (out.blocks[x.slice(1)]?.title ?? x) : x));
  assert.deepEqual(names, ["2026年", "x", "a", "w", "2025年", "y", "2024年", "c", "2023年", "z", "#full", "f"]);
  assert.deepEqual(putInto(d, [l("x", "2026-09-01")], rule(), "y24").order, ["#y26", "a", "#y24", "x", "c", "#full", "f"], "自己指定了區塊就放那裡");
  assert.deepEqual(putInto(d, [l("x", "2026-09-01")], rule({ place: "top" }), "gone").order, ["x", "#y26", "a", "#y24", "c", "#full", "f"]);
  const m = putInto(doc(["a"], { a: "2026-05-01" }), [l("x", "2026-09-01")], rule({ split: "month" }), "");
  assert.equal(m.blocks[m.order[1]!.slice(1)]!.title, "2026年9月");
});
