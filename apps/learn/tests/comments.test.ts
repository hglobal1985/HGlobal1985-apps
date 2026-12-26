/** 留言：誰能看能留、只有一層回覆、一個人只通知一次、改和刪、置頂、檢舉、封鎖、誰說讚。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { CommentPage, CommentRow, CommentSend, CoursePage, Likers, MarkHint, Todo } from "../src/shared.ts";
import { reportTodos } from "../src/domains/social/reports.ts";
import { Job } from "../src/kernel/jobs.ts";
import { type World, world } from "./world.ts";

const secret = { env: { MEDIA_URL_SECRET: "test-key" } };
const N1 = { kind: "play", id: "l-n1", lesson: "l-n1" } as const;
const say = (w: World, who: string, body: string, more: Partial<CommentSend> = {}, headers = {}) => w.as(who).post<{ row: CommentRow; n: number }>("/comments", { ...N1, body, ...more }, headers);
const list = async (w: World, who: string, q = "kind=play&id=l-n1") => (await w.as(who).get<CommentPage>(`/comments?${q}`)).body;
const told = (w: World, m: string) => w.all<{ title: string; link: string; n: number }>(`SELECT title, link, n FROM notices WHERE member_id = '${m}' AND type = 'comment' ORDER BY rowid`);

test("留言：會員、訪客都可以；新的在上面，回覆只有一層、舊的在上；數字跟著變", async () => {
  const w = await world(secret);
  const a = await say(w, "partner2", "很受用！", { sec: 75.4 });
  assert.equal(a.status, 200);
  assert.deepEqual([a.body.n, a.body.row.sec, a.body.row.on?.title, a.body.row.mine], [1, { raw: 75, shown: 75 }, "從一個決定開始", true]);
  const b = (await say(w, "partner", "謝謝你", { parent: a.body.row.id })).body.row;
  const c2 = (await say(w, "newbie", "我也是", { parent: b.id })).body.row;
  assert.equal(c2.parent, a.body.row.id, "回覆「回覆」掛在同一則主留言下面");
  await say(w, "newbie", "第二則");
  const p = await list(w, "partner");
  assert.deepEqual([p.n, p.items.map((r) => r.body), p.items[1]!.replies.map((r) => r.body)], [4, ["第二則", "很受用！"], ["謝謝你", "我也是"]]);
  assert.deepEqual([p.items[1]!.who.name, p.items[1]!.who.center, p.items[1]!.replies[0]!.who.speaker], ["陳示範", "示範一中心", true]);
  const page = (await w.as("partner").get<CoursePage>("/courses/c-night")).body;
  assert.equal(page.lessons.find((l) => l.id === "l-n1")!.comments, 4);
  const whole = await list(w, "partner", "course=c-night");
  assert.equal(whole.n, 4, "整門課的也看得到");
  assert.deepEqual(whole.items[0]!.spot, { kind: "play", id: "l-n1" }, "在整門課的清單裡按回覆，也要回到同一筆教材");
  // 訪客看得到的內容才能留；名字後面一定標「（訪客）」
  const g = await say(w, "guest", "加油", { kind: "play", id: "l-g1", lesson: "l-g1", name: "小華" });
  assert.deepEqual([g.body.row.who.name, g.body.row.who.guest, g.body.row.can.edit, g.body.row.can.report], ["小華（訪客）", true, true, false]);
  assert.equal((await say(w, "guest", "偷看")).status, 403);
  assert.deepEqual(await list(w, "guest"), { items: [], next: null, n: 0 });
});

test("通知：被回覆的、被 @ 的、分享者各一則，一個人只有一則，自己不通知；同一筆教材一天併成一則", async () => {
  const w = await world(secret);
  const a = (await say(w, "partner2", "第一則")).body.row;
  assert.deepEqual((await told(w, "partner")).map((n) => n.title), ["陳示範 在你分享的教材留言"]);
  assert.equal(await say(w, "partner2", "第二則").then((r) => r.status), 200);
  const one = await told(w, "partner");
  assert.deepEqual([one.length, one[0]!.n], [1, 2], "同一筆教材併成一則");
  const names = (await w.as("newbie").get<{ items: MarkHint[] }>("/comments/names?kind=play&id=l-n1")).body.items;
  assert.deepEqual(names.map((n) => n.name).slice(0, 2), ["林示範", "陳示範"]);
  const m = (await say(w, "newbie", "@陳示範 你好，@林示範 老師也好", { parent: a.id })).body.row;
  assert.deepEqual(m.marks.map((x) => x.name), ["陳示範", "林示範"]);
  assert.match(m.marks[0]!.href, /^\/TW\d+$/);
  assert.deepEqual((await told(w, "partner2")).map((n) => n.title), [`${m.who.name} 回覆了你的留言`], "被回覆又被標記，只有一則");
  assert.equal((await told(w, "partner")).at(-1)!.title, `${m.who.name} 在留言中提到你`);
  assert.match((await told(w, "partner2"))[0]!.link, /^\/course\/1\/comments\?focus=c/);
  assert.equal((await told(w, "newbie")).length, 0);
  // 改內容只通知新標記的人
  const before = (await told(w, "partner")).length;
  const e = await w.as("newbie").put<{ row: CommentRow }>(`/comments/${m.id}`, { body: "@陳示範 你好，@林示範 老師好" });
  assert.deepEqual([e.status, e.body.row.edited, e.body.row.parent], [200, true, a.id]);
  assert.equal((await told(w, "partner")).length, before);
});

test("改、刪：自己的才能改；分享者可以刪別人的；刪主留言連回覆一起，復原全部回來", async () => {
  const w = await world(secret);
  const a = (await say(w, "newbie", "主留言")).body.row;
  await say(w, "partner2", "回覆", { parent: a.id });
  assert.equal((await w.as("partner2").put(`/comments/${a.id}`, { body: "亂改" })).status, 403);
  assert.equal((await w.as("partner2").del(`/comments/${a.id}`)).status, 403);
  assert.equal((await list(w, "partner")).items[0]!.can.remove, true, "分享者");
  const d = await w.as("partner").del<{ undo: { id: string; label: string }; n: number }>(`/comments/${a.id}`);
  assert.deepEqual([d.body.n, d.body.undo.label], [0, "已刪除留言"]);
  assert.equal((await list(w, "partner")).items.length, 0);
  assert.equal((await w.as("partner").post(`/undo/${d.body.undo.id}`)).status, 200);
  assert.deepEqual((await list(w, "partner")).items.map((r) => r.replies.length), [1]);
  // 訪客：同一台裝置可以改、可以刪自己的
  const g = (await say(w, "guest", "加油", { kind: "play", id: "l-g1", lesson: "l-g1" })).body.row;
  assert.equal((await w.as("guest").put(`/comments/${g.id}`, { body: "加油！" })).status, 200);
  assert.equal((await w.as("guest").raw(`/api/v3/comments/${g.id}`, { method: "DELETE", headers: { "x-guest-id": "guest-other-0002" } })).status, 403);
  assert.equal((await w.as("guest").del(`/comments/${g.id}`)).body.undo, null);
});

test("置頂：分享者可以，一筆教材只有一則，新的換掉舊的；最多讚的排法、下一頁、指定一定要出現的那一則", async () => {
  const w = await world(secret);
  const ids: string[] = [];
  for (const [i, who] of ["partner2", "newbie", "reviewer", "partner2", "newbie", "reviewer"].entries()) ids.push((await say(w, who, `第 ${i} 則`)).body.row.id);
  w.env.DB.raw.exec("UPDATE comments SET created_at = '2026-12-01T00:00:0' || substr(body, 3, 1) || '.000Z'");
  assert.equal((await w.as("newbie").post(`/comments/${ids[1]}/pin`)).status, 403);
  await w.as("partner").post(`/comments/${ids[1]}/pin`);
  await w.as("partner").post(`/comments/${ids[2]}/pin`);
  const p = await list(w, "partner", "kind=play&id=l-n1&size=3");
  assert.deepEqual([p.items.map((r) => r.id), p.items[0]!.pinned, p.next], [[ids[2], ids[5], ids[4]], true, "3"]);
  assert.deepEqual((await list(w, "partner", "kind=play&id=l-n1&size=3&after=3")).items.map((r) => r.id), [ids[3], ids[1], ids[0]]);
  await w.as("partner").post("/like", { kind: "comment", id: ids[0], on: true });
  const top = await list(w, "partner", "kind=play&id=l-n1&size=3&sort=top");
  assert.deepEqual([top.items[1]!.id, top.items[1]!.likes, top.items[1]!.liked], [ids[0], 1, true]);
  assert.equal((await list(w, "partner", `kind=play&id=l-n1&size=2&focus=${ids[0]}`)).items[0]!.id, ids[0]);
});

test("太快、太長、空白都擋下來；封鎖以後看不到那個人；誰說讚", async () => {
  const w = await world(secret);
  assert.equal((await say(w, "newbie", "  \n ")).status, 400);
  assert.equal((await say(w, "newbie", "字".repeat(501))).status, 400);
  for (let i = 0; i < 10; i++) assert.equal((await say(w, "newbie", `${i}`)).status, 200);
  assert.equal((await say(w, "newbie", "第十一則")).status, 429);
  const id = (await list(w, "partner2")).items[0]!.id;
  await w.as("partner2").post(`/comments/${id}/block`);
  assert.equal((await list(w, "partner2")).items.length, 0);
  assert.equal((await list(w, "partner")).items.length, 10, "別人照樣看得到");
  await w.as("partner2").post(`/comments/${id}/block`, { on: false });
  assert.equal((await list(w, "partner2")).items.length, 10);
  await w.as("partner").post("/like", { kind: "play", id: "l-g1", on: true });
  await w.as("partner2").post("/like", { kind: "play", id: "l-g1", on: true });
  await w.as("guest").post("/like", { kind: "play", id: "l-g1", on: true });
  const l = (await w.as("partner").get<Likers>("/likers?kind=play&id=l-g1")).body;
  assert.deepEqual([l.items.map((x) => x.name), l.n, l.guests], [["林示範", "陳示範"], 3, 1]);
});

test("檢舉：主辦中心的管理者在待辦裡處理；刪掉或沒有問題都會收掉", async () => {
  const w = await world(secret);
  assert.equal((await say(w, "partner", "還沒報名", { kind: "course", id: "c-class", lesson: null })).status, 403);
  w.env.DB.raw.exec("INSERT INTO enrollments (member_id, course_id, state, at) VALUES ('partner', 'c-class', 'ok', '2026-12-01T00:00:00.000Z')");
  const bad = (await say(w, "partner", "廣告", { kind: "course", id: "c-class", lesson: null })).body;
  assert.equal(bad.row?.on ?? null, null);
  const todo = async (who: string) => (await w.as(who).get<{ groups: { kind: string; items: Todo[] }[] }>("/todos")).body.groups?.find((g) => g.kind === "talk")?.items ?? [];
  await w.as("partner2").post(`/comments/${bad.row.id}/report`, { why: "廣告" });
  await w.as("super").post(`/comments/${bad.row.id}/report`);
  const j = new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "測試", 1, 5);
  const wait = await reportTodos.waiting(j);
  assert.deepEqual([wait.length, wait[0]!.to], [1, ["president", "sound"]]);
  const t = await todo("president");
  assert.equal(t.length, 1, JSON.stringify(t));
  assert.ok(t[0]!.lines!.some((x) => x.includes("2 個人檢舉")));
  assert.equal((await w.as("partner2").post(`/comments/${bad.row.id}/settle`, { ok: true })).status, 409);
  assert.equal((await w.as("president").post(`/comments/${bad.row.id}/settle`, { ok: false })).status, 200);
  assert.deepEqual(await todo("president"), []);
  assert.equal((await list(w, "super", "course=c-class")).n, 0);
});
