/** 「搬家以後」：沒有搬過去的資料打勾、復原；六件大事一週後才問；報告換成資料庫的列。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type AfterPage, findOld, type OldSite, type TodayPage } from "../src/shared.ts";
import { type World, world } from "./world.ts";

type Tool = { leftRows(r: object, titleOf?: (id: string) => string | null): { id: number; kind: string; what: string; name: string; why: string; redo: string }[] };
const path = "../../../tools/move/lib/left.mjs"; // 搬資料的程式沒有型別檔，用變數載入
const { leftRows } = (await import(new URL(path, import.meta.url).href)) as Tool;

const REPORT = {
  at: "2026-12-26T01:00:00.000Z",
  skipped: [
    { area: "walk", what: "每月課表", id: "a", name: "示範中心 2026-11", why: "會員中心已經沒有這個中心", redo: "後台「課表」重新上傳" },
    { area: "walk", what: "每月課表", id: "b", name: "示範中心 2026-12", why: "會員中心已經沒有這個中心", redo: "後台「課表」重新上傳" },
    { area: "walk", what: "封面照片", id: "x", name: "c1", why: "只放一張封面", redo: "到編輯頁換封面" },
    { area: "orders", what: "報名紀錄", id: "O1", name: "", why: "這位會員已經不在", redo: "不用" },
  ],
  old: [
    { name: "learn.announcements", rows: 3, skip: "公告功能已經拿掉" },
    { name: "learn.center_broadcasts", rows: 1, skip: "公告功能已經拿掉" },
    { name: "learn.empty", rows: 0, skip: "空的" },
    { name: "learn.courses", rows: 9, skip: null },
  ],
  notes: [{ area: "admin", text: "操作紀錄搬了 10 筆" }],
};
const seed = (w: World) => {
  const st = w.env.DB.raw.prepare("INSERT INTO moved_left (id, kind, what, name, why, redo) VALUES (?, ?, ?, ?, ?, ?)");
  for (const r of leftRows(REPORT, (id) => (id === "c1" ? "銅章會議" : null))) st.run(r.id, r.kind, r.what, r.name, r.why, r.redo);
};

test("報告換成一列一列：不用處理的沒有去處、同一個原因的舊表合在一起、空的表不寫", () => {
  const rows = leftRows(REPORT, (id) => (id === "c1" ? "銅章會議" : null));
  assert.deepEqual(rows.map((r) => r.kind), ["at", "row", "row", "row", "row", "table", "note"]);
  assert.equal(rows[3]!.name, "銅章會議");
  assert.deepEqual([rows[4]!.name, rows[4]!.redo], ["O1", ""]);
  assert.equal(rows[5]!.name, "announcements、center_broadcasts");
});
test("打勾、復原、全部處理好就不再出現在「今天」；只有超級管理員看得到", async () => {
  const w = await world();
  seed(w);
  const me = w.as("super");
  const page = async () => (await me.get<AfterPage>("/admin/after")).body;
  const p = await page();
  assert.equal(p.at, REPORT.at);
  assert.deepEqual(p.todo.map((g) => [g.what, g.items.length, g.path]), [["每月課表", 2, "/admin/schedules"], ["封面照片", 1, ""]]);
  assert.deepEqual(p.fine.map((g) => g.what), ["報名紀錄"]);
  assert.equal(p.gone.length, 1);
  assert.deepEqual(p.notes, ["操作紀錄搬了 10 筆"]);
  const card = async () => (await me.get<TodayPage>("/admin/today")).body.groups.find((g) => g.kind === "after.left");
  assert.match((await card())!.items[0]!.title, /3 筆/);
  const ids = p.todo.flatMap((g) => g.items.map((x) => x.id));
  const r = await me.post<{ undo: { id: string } }>("/admin/after/left", { ids, done: true });
  assert.equal(r.status, 200);
  assert.equal(await card(), undefined);
  assert.equal((await me.post(`/undo/${r.body.undo.id}`)).status, 200);
  assert.match((await card())!.items[0]!.title, /3 筆/);
  assert.equal((await me.post("/admin/after/left", { ids: [] })).status, 400);
  assert.equal((await w.as("secretary").get("/admin/after")).status, 403);
});
test("六件大事：上線一週後才問；回答過、按一個月後再問就先不出現", async () => {
  const w = await world();
  const me = w.as("super");
  const at = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  const card = async () => (await me.get<TodayPage>("/admin/today")).body.groups.find((g) => g.kind === "after.big");
  assert.equal(await card(), undefined, "還沒搬家不問");
  const move = (days: number) => w.env.DB.raw.exec(`DELETE FROM moved_left; INSERT INTO moved_left (id, kind, name) VALUES (1, 'at', '${at(days)}')`);
  move(2);
  assert.equal(await card(), undefined);
  move(8);
  assert.match((await card())!.items[0]!.title, /6 件事/);
  assert.equal((await me.post("/admin/after/big", { key: "store", state: "want" })).status, 200);
  assert.match((await card())!.items[0]!.title, /5 件事/);
  assert.equal((await me.get<AfterPage>("/admin/after")).body.big["store"]!.state, "want");
  assert.equal((await me.post("/admin/after/big", { later: true })).status, 200);
  assert.equal(await card(), undefined);
  assert.equal((await me.get<AfterPage>("/admin/after")).body.big["store"]!.state, "want", "按之後再說不會弄丟已經回答的");
  assert.equal((await me.post("/admin/after/big", { key: "nope", state: "want" })).status, 400);
});

test("舊版封存：檔案桶裡有才看得到、只有超級管理員能看、不可以拿到別的檔案", async () => {
  const w = await world();
  const me = w.as("super");
  assert.deepEqual((await me.get("/admin/after/old")).body, { version: "", pages: [] });
  await w.env.MEDIA.put("old-site/index.json", JSON.stringify({ version: "8ae1573", pages: [{ name: "課表", url: "/courses", what: ["看課表"], code: "a.tsx", shots: { admin: ["1.jpg"] } }] }));
  await w.env.MEDIA.put("old-site/1.jpg", "圖");
  assert.equal((await me.get<OldSite>("/admin/after/old")).body.pages[0]!.name, "課表");
  assert.equal((await me.raw("/api/v3/admin/after/old/1.jpg")).headers.get("content-type"), "image/jpeg");
  assert.equal((await me.get("/admin/after/old/2.jpg")).status, 404);
  assert.equal((await me.get("/admin/after/old/index.json")).status, 404);
  assert.equal((await w.as("partner").raw("/api/v3/admin/after/old/1.jpg")).status, 403);
});
test("找舊網站的頁：名字、功能、網址都找得到，可以只看某一種身分", () => {
  const page = (name: string, url: string, what: string[], shots: OldSite["pages"][number]["shots"]) => ({ name, url, what, code: "", shots });
  const pages = [page("課表", "/schedules", ["每月課表上傳"], { admin: ["1.jpg"] }), page("找課頁", "/courses", ["中心、系列"], { partner: ["2.jpg"], guest: ["3.jpg"] })];
  assert.deepEqual(findOld(pages, "上傳 課表").map((p) => p.name), ["課表"]);
  assert.deepEqual(findOld(pages, "COURSES").map((p) => p.name), ["找課頁"]);
  assert.deepEqual(findOld(pages, "", "guest").map((p) => p.name), ["找課頁"]);
  assert.equal(findOld(pages, "", "consumer").length, 0);
});
test("舊截圖的清單：一頁一筆，找得到舊程式的檔案，中文檔名換成編號", async () => {
  const file = "../../../tools/move/old-site.mjs";
  const t = (await import(new URL(file, import.meta.url).href)) as {
    codeFiles(files: string[]): Map<string, string>;
    pagesOf(md: string, x: { code: Map<string, string>; names: Map<string, string>; items: Map<string, string> }): OldSite["pages"];
    numbered(pages: OldSite["pages"]): { pages: OldSite["pages"]; files: Map<string, string> };
  };
  const code = t.codeFiles(["(tabs)/index.tsx", "admin/usage.tsx", "chat/[id].tsx"]);
  assert.equal(code.get("tabs-index"), "apps/mobile/app/(tabs)/index.tsx");
  assert.equal(code.get("chat-id"), "apps/mobile/app/chat/[id].tsx");
  const md = "| 網址 | 變化 | 檔案 | 清單號碼 |\n|---|---|---|---|\n| `/` | — | partner/tabs-index.jpg（＋-長）、guest/tabs-index.jpg | 2-001 |\n| `/admin/usage?x=1` | 圖表 | admin/admin-usage@圖表.jpg | 3-001 3-002 |\n| `/open-guide` | — | 沒拍到 | 5-096 |";
  const pages = t.pagesOf(md, { code, names: new Map([["/admin/usage", "用量"]]), items: new Map([["2-001", "首頁：直接開始播"], ["3-002", "看用量"]]) });
  assert.deepEqual(pages.map((p) => [p.name, p.code.split("/").pop(), p.what]), [["首頁", "index.tsx", ["首頁：直接開始播"]], ["用量・圖表", "usage.tsx", ["看用量"]]]);
  const n = t.numbered(pages);
  assert.deepEqual(n.pages[0]!.shots, { partner: ["1.jpg", "2.jpg"], guest: ["3.jpg"] });
  assert.equal(n.files.get("partner/tabs-index-長.jpg"), "2.jpg");
});
