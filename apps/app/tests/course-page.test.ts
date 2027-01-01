/** 課程頁清單上的字：上台者、分塊、要展開哪一塊、小字、日期。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { blockNote, blocksOf, canPlay, fileBlocks, hasTurns, HEART, NO_PICK, noteOf, onlyIn, openAtFirst, pickRows, playBlocks, speakerLines, speakersOf } from "@shared/watch/steps.ts";
import { FULL_BLOCK } from "@shared/full.ts";
import { infoRows, infoSay } from "@shared/watch/info.ts";
import { solveShut } from "@shared/watch/mask.ts";
import { dayLine, isAhead, placeLine } from "@shared/watch/when.ts";
import type { CoursePage, PageLesson, PagePerson } from "@shared/watch/course.ts";

const who = (id: string, name: string, rank = "", title = "", role = "speaker") => ({ id, name, rank, title, role }) as PageLesson["people"][number];
const lesson = (id: string, x: Partial<PageLesson> = {}): PageLesson =>
  ({ id, play: `p-${id}`, title: id, people: [], media: "youtube", seconds: 600, files: [], marks: { lead: false, topic: false, summary: false, full: false, short: false }, gate: { see: true, open: true, why: null, text: "" }, likes: 0, liked: false, comments: 0, my: null, on: null, ...x }) as PageLesson;

test("上台者：名字、獎銜、傳統職業；夫妻合成一行；主持人寫清楚", () => {
  const people = new Map<string, PagePerson>([["a", { spouse: "b" } as PagePerson], ["b", { spouse: "a" } as PagePerson]]);
  assert.equal(speakersOf([who("a", "林示範", "鑽石"), who("b", "王範例", "鑽石")], people), `林示範${HEART}王範例・鑽石`);
  assert.equal(speakersOf([who("a", "林示範", "鑽石", "創辦人"), who("c", "陳測試", "", "", "host")], people), "林示範・鑽石・創辦人、主持 陳測試");
  assert.equal(speakersOf([], people), "");
  // 列表：一位一行；夫妻兩個人的傳統職業輪流出現
  const pair = [who("a", "林示範", "鑽石", "護理師"), who("b", "王範例", "鑽石", "工程師"), who("c", "陳測試", "", "", "host")];
  assert.equal(hasTurns(pair, people), true);
  assert.deepEqual(speakerLines(pair, people), [`林示範${HEART}王範例・鑽石・護理師`, "主持 陳測試"]);
  assert.equal(speakerLines(pair, people, 1)[0], `林示範${HEART}王範例・鑽石・工程師`);
});
test("分塊：完整版影片排最後；一進來展開第一個區塊，網址有指定就只打開那一塊", () => {
  const all = Array.from({ length: 20 }, (_, i) => lesson(`l${i}`));
  const page = {
    lessons: [...all, lesson("whole", { seconds: 7200 })], full: ["whole"],
    blocks: [{ id: "x", no: 1, title: "上集", seconds: 6000, from: null, lessons: all.slice(0, 10).map((l) => l.id) }, { id: "y", no: 2, title: "下集", seconds: 6000, from: null, lessons: all.slice(10).map((l) => l.id) }],
  } as unknown as CoursePage;
  const blocks = blocksOf(page);
  assert.deepEqual(blocks.map((b) => [b.title, b.rows.length]), [["上集", 10], ["下集", 10], [FULL_BLOCK, 1]]);
  assert.deepEqual([...openAtFirst(blocks, { lesson: null, block: null })], ["x"]);
  assert.deepEqual([...openAtFirst([{ ...blocks[0]!, id: "", title: "" }, ...blocks.slice(1)], { lesson: null, block: null })], ["y"], "沒有區塊的那幾筆本來就列著，展開第一個有標題的");
  assert.deepEqual([...openAtFirst(blocks, { lesson: "l12", block: null })], ["y"], "網址指定的那一堂要看得到");
  assert.deepEqual([...openAtFirst(blocks, { lesson: null, block: "1" })], ["x"], "網址指定的那一塊");
  assert.deepEqual([...openAtFirst([{ ...blocks[0]!, id: "" }, blocks[2]!], { lesson: null, block: null })], ["", "full"], "沒有分區塊的直接全部列出來");
  assert.equal(blockNote(blocks[0]!), "10 堂・100 分鐘");
});
test("列表、縮圖只列能播的；PDF、簡報、連結只在附件；整塊都是檔案的那一塊不出現", () => {
  const file = (id: string, type: string, x: Partial<PageLesson> = {}) => lesson(id, { media: null, seconds: 0, files: [{ id: `f-${id}`, name: id, kind: "file", type, size: 1 }] as PageLesson["files"], ...x });
  const lessons = [lesson("v"), file("pdf", "pdf"), file("mp4", "video"), lesson("talk", { media: null }), file("only", "ppt"), file("fullpdf", "pdf"), lesson("whole")];
  const page = { lessons, full: ["fullpdf", "whole"], blocks: [{ id: "x", no: 1, title: "上集", seconds: 0, from: null, lessons: ["v", "pdf", "mp4", "talk"] }, { id: "y", no: 2, title: "講義", seconds: 0, from: null, lessons: ["only"] }] } as unknown as CoursePage;
  const blocks = blocksOf(page);
  assert.deepEqual(playBlocks(blocks).map((b) => b.rows.map((l) => l.id)), [["v", "mp4", "talk"], ["whole"]]);
  assert.deepEqual(fileBlocks(blocks).map((b) => b.rows.map((l) => l.id)), [["pdf", "mp4"], ["only"], ["fullpdf"]]);
  assert.equal(blockNote(fileBlocks(blocks)[0]!), "2 份");
  assert.deepEqual(lessons.filter(canPlay).map((l) => l.id), ["v", "mp4", "whole"], "大頭照上疊播放鈕的");
});
test("教材列的小字", () => {
  assert.equal(noteOf(lesson("a", { my: { pct: 62, pos: 10, done: false }, seconds: 6660 })), "111 分鐘", "看到第幾成看大頭照的外框，不寫字");
  assert.equal(noteOf(lesson("a", { my: { pct: 100, pos: null, done: true } })), "10 分鐘");
  assert.equal(noteOf(lesson("a", { media: null, seconds: 0, files: [{ id: "f", name: "講義", kind: "file", type: "ppt", size: 12_582_912 }] })), "12.0 MB", "是哪一種檔案用圖示表示，不寫字");
});
test("日期：同一年的結束日不寫年份；活動資訊加上星期；還沒開始的看得出來", () => {
  assert.equal(dayLine({ starts: null, ends: null }), "");
  assert.equal(dayLine({ starts: "2026-10-12", ends: "2026-10-13" }), "2026年10月12日～10月13日");
  assert.equal(dayLine({ starts: "2026-12-31", ends: "2027-01-01" }), "2026年12月31日～2027年1月1日");
  assert.equal(dayLine({ starts: "2026-10-12T11:00:00Z", ends: "2026-10-12T13:00:00Z" }), "2026年10月12日 19:00～21:00");
  assert.equal(dayLine({ starts: "2026-10-12", ends: null }, true), "2026年10月12日（一）");
  assert.equal(placeLine({ location: "示範地點", online: true }), "線上");
  assert.equal(isAhead({ starts: "2026-10-12T11:00:00Z" }, Date.parse("2026-10-12T10:00:00Z")), true);
  assert.equal(isAhead({ starts: "2026-10-12T11:00:00Z" }, Date.parse("2026-10-12T12:00:00Z")), false);
});
test("活動資訊：沒有資料的不出現，收起來時寫裡面有什麼", () => {
  const page = {
    card: { id: "88", edm: null, starts: "2026-10-12", ends: null, online: false, location: "", series: { id: "1", name: "示範系列" }, lessons: 6, minutes: 510, price: null, priceTba: false, needsEnroll: true },
    hosts: [{ name: "新竹中心", path: "/center/a" }, { name: "台中中心", path: "/center/b" }], place: null, can: { edit: false, materials: false, roster: false, words: false },
    info: { cats: ["分享"], brands: [], updated: "2026-12-01", who: "所有會員", download: "", kinds: [] },
  } as unknown as CoursePage;
  const rows = infoRows(page);
  assert.deepEqual(rows.map((r) => r.key), ["date", "hosts", "series", "cats", "lessons", "who", "updated"]);
  assert.equal(rows.find((r) => r.key === "hosts")!.text, "新竹中心、台中中心");
  assert.equal(rows.find((r) => r.key === "lessons")!.text, "6 堂・約 8.5 小時");
  assert.equal(infoSay(rows), "日期、主辦、系列等");
  assert.deepEqual(infoRows({ ...page, can: { ...page.can, roster: true } }).at(-1), { key: "roster", label: "名單", text: "報名名單", href: "/course/88/roster" });
});
test("看不到的都要寫怎麼辦：照他真正的情形說，改了也沒有用的不叫他改", () => {
  const v = { kind: "consumer", rankName: "", center: "", system: "", waiting: [] } as unknown as NonNullable<Parameters<typeof solveShut>[0]>;
  const shut = solveShut(v, "audience", ["partner"])!;
  assert.deepEqual([shut.steps.length, shut.key!.href], [3, "/me/settings/profile?open=who"]);
  assert.match(shut.steps[1]!, /安麗事業經營者/);
  assert.match(solveShut({ ...v, waiting: ["center"] } as typeof v, "audience", ["partner"])!.steps.join(), /已經送出.*審核中/);
  assert.equal(solveShut({ ...v, kind: "partner", system: "別的系統" } as typeof v, "audience", ["consumer"])!.key, undefined);
  assert.match(solveShut(v, "rank")!.steps[0]!, /更新我的獎銜/);
  // 每一步都要一眼看完
  for (const why of ["audience", "partner", "center", "rank", "link"] as const) for (const x of solveShut(v, why, ["partner"])!.steps) assert.ok([...x].length <= 14, x);
  assert.deepEqual(solveShut(null, "login", ["partner"])!.steps[0], "登入或註冊");
  assert.equal(solveShut(v, "enroll"), null, "報名的畫面上本來就有按鈕");
  assert.equal(solveShut(null, "login"), null);
});

test("獎銜寫簡稱、傳統職業照原文；傳統職業有好幾個時輪流", () => {
  const list = [who("a", "林示範", "全球獎銜創辦人執行專才鑽石", "示範系統創辦人、會長")];
  assert.equal(hasTurns(list, new Map()), true);
  assert.equal(speakersOf(list, new Map()), "林示範・GAR.F.EDC・示範系統創辦人");
  assert.equal(speakerLines(list, new Map(), 1)[0], "林示範・GAR.F.EDC・會長");
  assert.equal(speakerLines(list, new Map(), 2)[0], "林示範・GAR.F.EDC・示範系統創辦人");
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
