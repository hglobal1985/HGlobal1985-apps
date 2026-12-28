/** 匯入：名稱怎麼取、放在哪裡。例子都是杜杜龍實際用過的規則。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { blankSync, cleanSync, cnNumber, type FoundItem, leadNumber, listLink, type SyncMark, syncName, syncNames, putInto, refsIn, splitOf, takeIn, firstTypes, settledTypes, typeAndSize, typesIn, typesOn, wanted } from "../src/imports.ts";
import { type DirPick, dirRows, flipDir, flipFile, type FoundDir, isPicked, TOP_DIR } from "../src/import-dirs.ts";
import { kindOfDrive } from "../src/links.ts";
import { blankBlock, blankDoc, blankLesson, type StudioDoc } from "../src/studio.ts";

const rule = (more = {}) => ({ ...blankSync(), ...more });
const doc = (order: string[], days: Record<string, string | null> = {}, blocks: Record<string, string> = {}, titles: Record<string, string> = {}): StudioDoc => ({
  ...blankDoc(), order,
  blocks: Object.fromEntries(Object.entries(blocks).map(([id, title]) => [id, blankBlock(id, { title })])),
  lessons: Object.fromEntries(order.filter((x) => !x.startsWith("#")).map((id) => [id, blankLesson(id, { title: titles[id] ?? id, on: days[id] ?? null })])),
});
const l = (id: string, on: string | null, title = id) => blankLesson(id, { title, on });

test("名稱：影片標題、上傳日期、自己訂的規則；標題寫的年月優先；沒有主持人就連括號一起省略", () => {
  const x = { title: "會長翡翠鑽石會議 2026年11月 主持：王示範", on: "2026-11-20" };
  assert.equal(syncName(rule(), x), x.title);
  assert.equal(syncName(rule({ name: "{上傳日期}" }), x), "2026年11月20日");
  assert.equal(syncName(rule({ name: "{年}年{月}月（主持{主持}）" }), x), "2026年11月（主持王示範）");
  assert.equal(syncName(rule({ name: "{年}年{月}月（主持{主持}）" }), { title: "會議", on: "2026-03-14" }), "2026年3月");
  assert.equal(syncName(rule({ name: "{年}年{月}月{日}日 對焦" }), { title: "小線對焦", on: "2026-03-14" }), "2026年3月14日 對焦");
  // 標題寫 10 月、影片 11 月才上傳：不亂補「日」
  assert.equal(syncName(rule({ name: "{年}年{月}月{日}日 對焦" }), { title: "2026年10月 小線對焦", on: "2026-11-02" }), "2026年10月 對焦");
  assert.equal(syncName(rule({ drop: ["安麗價值系列｜"], digits: true }), { title: "安麗價值系列｜二十一：一場改變", on: null }), "21：一場改變");
  assert.equal(syncName(rule({ digits: true }), { title: "一場夢", on: null }), "一場夢", "後面沒有分隔符號的不是編號");
  assert.equal(syncName(rule({ name: "簡報{年}年{月}月 白金溝通會{括號}" }), { title: "202611 線上白金溝通會(淨熱組/公益)", on: "2026-11-05" }), "簡報2026年11月 白金溝通會（淨熱組/公益）");
  assert.equal(syncName(rule({ drop: ["整個標題"] }), { title: "整個標題", on: null }), "整個標題", "全部被拿掉時留原本的，不會變成沒有名字");
});

test("名稱重複：加上（月/日）才分得出來；規則本來就寫到日的不加", () => {
  const items = [{ title: "a 2026年11月", on: "2026-11-03" }, { title: "b 2026年11月", on: "2026-11-20" }, { title: "c 2026年10月", on: "2026-10-01" }];
  assert.deepEqual(syncNames(rule({ name: "{年}年{月}月" }), items), ["2026年11月（11/3）", "2026年11月（11/20）", "2026年10月"]);
  assert.deepEqual(syncNames(rule({ name: "{年}年{月}月" }), [items[2]!], new Set(["2026年10月"])), ["2026年10月（10/1）"]);
  assert.deepEqual(syncNames(rule({ name: "{年}年{月}月{日}日" }), [items[0]!, items[0]!]), ["2026年11月3日", "2026年11月3日"]);
});

test("只加標題有這些字的；國字數字、開頭的數字；網址認得出是一整份", () => {
  assert.deepEqual(wanted([{ title: "總裁開講｜一" }, { title: "別的" }], rule({ only: ["總裁開講｜", "基石"] })).length, 1);
  assert.deepEqual([cnNumber("二十一"), cnNumber("一百零五"), cnNumber("十"), cnNumber("a")], [21, 105, 10, null]);
  assert.deepEqual([leadNumber("12：開始"), leadNumber("第3集"), leadNumber("二、後來"), leadNumber("後來")], [12, 3, 2, null]);
  assert.deepEqual(listLink("https://www.youtube.com/playlist?list=PLdemo000001&si=x"), { kind: "list", ref: "PLdemo000001", url: "https://www.youtube.com/playlist?list=PLdemo000001" });
  assert.equal(listLink("https://drive.google.com/drive/folders/1bckEgllJGpG7NGSAVy?usp=sharing")!.kind, "drive");
  assert.equal(listLink("https://www.youtube.com/watch?v=abcdefghijk&list=PLdemo000001"), null, "清單裡的某一支影片，加那一支就好");
  assert.deepEqual(cleanSync({ name: "", only: ["a", "", 3], place: "亂寫", split: "month" }), { ...blankSync(), only: ["a"], split: "month" });
});

test("只要這幾種檔案：PPTX 和 PDF 留下來，其他的不加；沒選就全部都加", () => {
  const files = ([["甲.pptx", ""], ["乙.pdf", "application/pdf"], ["丙", "application/vnd.google-apps.document"], ["丁", "application/vnd.openxmlformats-officedocument.presentationml.presentation"], ["戊.docx", ""]] as const).map(([title, mime]) => ({ title, what: kindOfDrive(title, mime) }));
  assert.deepEqual(files.map((x) => x.what), ["ppt", "pdf", "google_docs", "ppt", "word"]);
  assert.deepEqual(wanted(files, rule({ types: ["ppt", "pdf"] })).map((x) => x.title), ["甲.pptx", "乙.pdf", "丁"]);
  assert.deepEqual(wanted(files, rule({ types: ["ppt"], only: ["甲"] })).length, 1, "標題的字也要對");
  assert.deepEqual(wanted(files, rule()).map((x) => x.title), ["甲.pptx", "乙.pdf", "丁", "戊.docx"], "沒有挑過：線上文件不加，要自己勾");
  const online = files.filter((x) => x.what === "google_docs");
  assert.equal(wanted(online, rule()).length, 1, "整份都是線上文件才加");
  assert.deepEqual(["document", "presentation", "spreadsheet", "form", "drawing"].map((x) => kindOfDrive("2026 簡報.pptx", `application/vnd.google-apps.${x}`)), ["google_docs", "google_slides", "google_sheets", "google_forms", "google_drive"], "名稱寫著 pptx 也一樣：Google 說是線上文件就是");
  for (const what of ["google_docs", "google_slides", "google_sheets", "google_forms", "google_drive"] as const)
    for (const types of [[], ["ppt"], ["pdf"], ["ppt", "pdf"]] as const) assert.equal(wanted([...files, { title: "公告 PPT", what }], rule({ types: [...types] })).some((x) => x.what === what), false, "挑了 PPTX、PDF 就不會混進線上文件");
  assert.deepEqual([typeAndSize("google_docs", 1024), typeAndSize("ppt", 12_582_912), typeAndSize("pdf", 0)], ["Google 文件（線上文件，沒有檔案大小）", "PPTX 簡報・12.0 MB", "PDF"]);
  assert.deepEqual(typesIn(files, ["excel"]).map((x) => `${x.label} ${x.count}`), ["PPTX 簡報 2", "PDF 1", "Google 文件 1", "Word 1", "Excel 0"]);
  const all = ["ppt", "google_docs", "pdf"] as const;
  assert.deepEqual([typesOn(all, []), typesOn(["google_docs"], []), typesOn(all, ["google_docs"])], [["ppt", "pdf"], ["google_docs"], ["google_docs"]], "先勾真的檔案；挑過就照挑的");
  assert.deepEqual([firstTypes(files), firstTypes(online), firstTypes([{}])], [["ppt", "pdf", "word"], ["google_docs"], []], "一開始勾的一定存成清單；影片清單沒有檔案類型");
  assert.deepEqual(cleanSync({ types: ["pdf", "pdf", "亂寫"] }).types, ["pdf"]);
  assert.deepEqual(cleanSync({}).types, [], "以前存的設定：每一種都加");
});

test("以前沒存檔案類型的：照卡裡已經有的那幾種定下來，不會每一種都加", () => {
  const f = (ref: string, what: FoundItem["what"]): FoundItem => ({ ref, title: ref, on: null, media: null, file: null, what, people: [], same: "", have: false, gone: false });
  const items = [f("drive:a", "ppt"), f("drive:b", "pdf"), f("drive:c", "image"), f("drive:d", "word")];
  const d = doc(["l1", "l2"]);
  const known = new Map<string, SyncMark>([["drive:a", { ref: "drive:a", lesson: "l1", name: "" }], ["drive:b", { ref: "drive:b", lesson: "l2", name: "" }], ["drive:c", { ref: "drive:c", lesson: "刪掉了", name: "" }]]);
  assert.deepEqual(settledTypes(items, d, known), ["ppt", "pdf"]);
  assert.deepEqual(settledTypes(items, d, new Map()), ["ppt", "pdf", "image", "word"], "一個都還沒加過：照現在看到的");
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

const yt = (n: number, title: string, on: string | null = null): FoundItem => {
  const ref = `video${String(n).padStart(6, "0")}`;
  return { ref: `yt:${ref}`, title, on, media: { id: `yt:${ref}`, type: "youtube", ref, seconds: 90, ratio: null, title, poster: null, hls: null, dead: null }, file: null, people: [], same: "", have: false, gone: false };
};
test("加進卡裡：已經有的不重複、刪掉過的不加回來；規則改了只改還沒被人改過名稱的", () => {
  const list = [yt(1, "一月會議", "2026-01-05"), yt(2, "二月會議", "2026-02-05"), yt(3, "三月會議", "2026-03-05")];
  const one = takeIn(doc([]), list, rule(), "");
  assert.deepEqual(one.doc.order.map((id) => one.doc.lessons[id]!.title), ["三月會議", "二月會議", "一月會議"]);
  assert.deepEqual([one.added.length, one.added[0]!.media, one.added[0]!.minutes], [3, "yt:video000001", 2]);
  const known = new Map<string, SyncMark>(one.marks.map((m) => [m.ref, m]));
  // 二月被人改過名稱、三月被刪掉
  const [jan, feb, mar] = one.marks.map((m) => m.lesson!) as [string, string, string];
  const { [mar]: _, ...left } = one.doc.lessons;
  const now: StudioDoc = { ...one.doc, order: one.doc.order.filter((x) => x !== mar), lessons: { ...left, [feb]: { ...left[feb]!, title: "二月（精華）" } } };
  const two = takeIn(now, [...list, yt(4, "四月會議", "2026-04-05")], rule({ name: "2026 {標題}" }), "", known);
  assert.deepEqual(two.doc.order.map((id) => two.doc.lessons[id]!.title), ["2026 四月會議", "二月（精華）", "2026 一月會議"]);
  assert.deepEqual([two.added.length, two.renamed, two.doc.lessons[jan]!.title], [1, 1, "2026 一月會議"]);
  assert.deepEqual(two.marks.map((m) => m.ref), ["yt:video000001", "yt:video000004"]);
});
test("加進卡裡：不在網站上播的存成連結，下次一樣認得；網頁檔案換了網址就更新", () => {
  const out = takeIn(doc([]), [yt(1, "一月會議")], rule({ inApp: false }), "");
  const l = out.added[0]!;
  assert.deepEqual([l.media, l.files[0]!.url], [null, "https://www.youtube.com/watch?v=video000001"]);
  assert.equal(refsIn(out.doc).get("yt:video000001"), l.id);
  const file = (url: string): FoundItem => ({ ref: "page:年度報告", title: "年度報告", on: null, media: null, people: [], same: "", have: false, gone: false, file: { id: "f", main: true, name: "年度報告", kind: "link", type: "pdf", key: null, hash: null, url, size: 0, mime: "" } });
  const a = takeIn(doc([]), [file("https://example.com/a.pdf")], rule({ place: "top" }), "");
  const b = takeIn(a.doc, [file("https://example.com/b.pdf")], rule({ place: "top" }), "", new Map(a.marks.map((m) => [m.ref, m])));
  assert.deepEqual([b.added.length, b.doc.lessons[a.added[0]!.id]!.files[0]!.url], [0, "https://example.com/b.pdf"]);
});

// ───────────── 資料夾裡的資料夾 ─────────────
const tree: FoundDir[] = [
  { id: TOP_DIR, name: "最外層的檔案", up: "", state: "ok" },
  { id: "dirAAAAA", name: "甲", up: "", state: "ok" },
  { id: "dirBBBBB", name: "甲裡面的乙", up: "dirAAAAA", state: "ok" },
  { id: "dirCCCCC", name: "甲裡面的丙", up: "dirAAAAA", state: "ok" },
];
const at = (ref: string, ...path: string[]) => ({ ref, title: ref, what: "pdf" as const, at: path });
const inTree = [at("0", TOP_DIR), at("a1", "dirAAAAA"), at("a2", "dirAAAAA"), at("b1", "dirAAAAA", "dirBBBBB"), at("b2", "dirAAAAA", "dirBBBBB"), at("c1", "dirAAAAA", "dirCCCCC")];
const picked = (p: DirPick) => inTree.filter((x) => isPicked(x, p)).map((x) => x.ref).join();
test("資料夾整個不要：裡面每一層都不加，以後自動檢查也照這個；規則存得下來", () => {
  const p = flipDir(inTree, tree, { skip: [], off: new Set() }, "dirAAAAA", false);
  assert.equal(picked(p), "0");
  const r = cleanSync(rule({ skipDirs: [...p.skip, "壞的 編號", 3 as never] }));
  assert.deepEqual(r.skipDirs, ["dirAAAAA"]);
  assert.deepEqual(wanted([...inTree, at("a9", "dirAAAAA")], r).map((x) => x.ref), ["0"], "之後新放進去的也不加");
  assert.equal("skipDirs" in cleanSync(rule()), false, "沒有挑過的，存的樣子和以前一樣");
  assert.equal(picked(flipDir(inTree, tree, p, TOP_DIR, false)), "", "最外層的檔案也可以整個不要");
});
test("外面整個不要時，勾回裡面的一個：只多那一個，其他的照樣不要", () => {
  const none = flipDir(inTree, tree, { skip: [], off: new Set() }, "dirAAAAA", false);
  const one = flipFile(inTree, tree, none, inTree[3]!);
  assert.equal(picked(one), "0,b1");
  assert.ok(one.skip.includes("dirCCCCC") && !one.skip.includes("dirAAAAA"));
  const sub = flipDir(inTree, tree, none, "dirBBBBB", true);
  assert.equal(picked(sub), "0,b1,b2");
  assert.equal(picked(flipDir(inTree, tree, sub, "dirAAAAA", true)), "0,a1,a2,b1,b2,c1", "整個勾回來就全部都要");
  assert.equal(picked(flipFile(inTree, tree, { skip: [], off: new Set() }, inTree[1]!)), "0,a2,b1,b2,c1");
});
test("畫面上每個資料夾寫連同裡面有幾個、勾了幾個；這張卡已經有的不算", () => {
  const p = flipDir(inTree, tree, { skip: [], off: new Set(["a1"]) }, "dirBBBBB", false);
  const rows = dirRows(tree, inTree, p, (x) => x.ref === "c1");
  assert.deepEqual(rows.map((d) => [d.name, d.depth, d.own.length, d.n, d.on]), [["最外層的檔案", 0, 1, 1, 1], ["甲", 0, 2, 4, 1], ["甲裡面的乙", 1, 2, 2, 0], ["甲裡面的丙", 1, 1, 0, 0]]);
});
