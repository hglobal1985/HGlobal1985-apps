import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { CourseComment, CourseDetail, Notice } from "../src/contract.ts";
import type { Env } from "../src/d1.ts";
import { centerKey } from "../src/central.ts";
import { createTestDb } from "./sqlite-d1.ts";

function setup() {
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on" };
  const db = env.DB;
  const call = async <T = Record<string, unknown>,>(method: string, path: string, opts: { token?: string; body?: unknown } = {}) => {
    const res = await handleApi(
      new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }),
      env,
    );
    return { status: res.status, data: (await res.json()) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", { body: { sub } })).data.token;
  return { call, login, db };
}

test("會長也可報名：開啟後會長不受獎銜限制，其他人仍依獎銜", async () => {
  const { call, login } = setup();
  const [admin, pres, silver] = await Promise.all(["demo-admin", "demo-president", "demo-silver"].map(login));
  await call("PATCH", "/admin/courses/growth", { token: admin, body: { minRankCode: "Diamond" } });
  assert.equal((await call<CourseDetail>("GET", "/courses/growth", { token: pres })).data.eligible, false, "翡翠會長未達鑽石");
  assert.equal((await call("POST", "/orders", { token: pres, body: { courseIds: ["growth"] } })).status, 403);
  const c = (await call<CourseDetail>("PATCH", "/admin/courses/growth", { token: admin, body: { allowPresident: true } })).data;
  assert.equal(c.allowPresident, true);
  assert.equal((await call<CourseDetail>("GET", "/courses/growth", { token: pres })).data.eligible, true);
  assert.equal((await call("POST", "/orders", { token: pres, body: { courseIds: ["growth"] } })).status, 200, "免費課程也要手動報名，會長可以報名");
  assert.equal((await call("POST", "/orders", { token: silver, body: { courseIds: ["growth"] } })).status, 403);
});

test("留言板：登入才能看與留言；檢舉通知總部一次；封鎖後看不到對方；管理員可隱藏；本人可刪除", async () => {
  const { call, login } = setup();
  const [admin, a, b] = await Promise.all(["demo-admin", "demo-student", "demo-silver"].map(login));
  assert.equal((await call("GET", "/courses/start/comments")).status, 401);
  assert.equal((await call("POST", "/courses/start/comments", { token: a, body: { body: "  " } })).status, 400);
  await call("POST", "/courses/start/comments", { token: a, body: { body: "這堂課很棒" } });
  const list = (await call<CourseComment[]>("POST", "/courses/start/comments", { token: b, body: { body: "不當內容" } })).data;
  assert.deepEqual(list.map((c) => [c.authorName, c.mine]), [["測試學員（銀章）", true], ["測試學員", false]]);
  const bad = list[0];
  assert.equal((await call("POST", `/comments/${bad.id}/report`, { token: b, body: {} })).status, 400, "不能檢舉自己");
  await call("POST", `/comments/${bad.id}/report`, { token: a, body: { reason: "廣告" } });
  await call("POST", `/comments/${bad.id}/report`, { token: a, body: { reason: "廣告" } });
  // 被檢舉的留言是總部的待辦（杜杜龍 2026-12-06），不是通知。
  assert.equal((await call<{ comments: number }>("GET", "/my/tasks", { token: admin })).data.comments, 1);
  assert.equal((await call<Notice[]>("GET", "/notifications", { token: admin })).data.length, 0);
  // 封鎖：a 不再看到 b 的留言；b 自己仍看得到
  await call("POST", `/comments/${bad.id}/block`, { token: a });
  assert.deepEqual((await call<CourseComment[]>("GET", "/courses/start/comments", { token: a })).data.map((c) => c.body), ["這堂課很棒"]);
  assert.equal((await call<CourseComment[]>("GET", "/courses/start/comments", { token: b })).data.length, 2);
  // 管理員：檢舉清單與隱藏
  assert.equal((await call("GET", "/admin/comments", { token: a })).status, 403);
  const reported = (await call<CourseComment[]>("GET", "/admin/comments", { token: admin })).data;
  assert.deepEqual(reported.map((c) => [c.body, c.reports, c.courseTitle]), [["不當內容", 1, "把目標變成每天的行動"]]);
  await call("PATCH", `/admin/comments/${bad.id}`, { token: admin, body: { hidden: true } });
  assert.equal((await call<CourseComment[]>("GET", "/courses/start/comments", { token: b })).data.length, 1, "隱藏後一般會員都看不到");
  assert.equal((await call<CourseComment[]>("GET", "/courses/start/comments", { token: admin })).data.find((c) => c.id === bad.id)!.hidden, true);
  // 本人刪除；別人不能刪
  const mine = (await call<CourseComment[]>("GET", "/courses/start/comments", { token: a })).data[0];
  assert.equal((await call("DELETE", `/comments/${mine.id}`, { token: b })).status, 403);
  assert.equal((await call("DELETE", `/comments/${mine.id}`, { token: a })).status, 200);
  // 留言頻率限制
  for (let i = 0; i < 10; i++) await call("POST", "/courses/talk/comments", { token: a, body: { body: `第 ${i} 則` } });
  assert.equal((await call("POST", "/courses/talk/comments", { token: a, body: { body: "太多了" } })).status, 429);
});

test("留言板升級（杜杜龍 2026-12-10）：回覆、編輯、@ 標記分享者通知、中心卡管理員可刪自己中心的留言", async () => {
  const { call, login, db } = setup();
  const [admin, a, b, pres] = await Promise.all(["demo-admin", "demo-student", "demo-silver", "demo-president"].map(login));
  // 分享者「王小明」綁定 demo-silver；「李大華」沒有綁定（標記了但沒人收通知）
  await db.prepare("UPDATE lessons SET sharer = '王小明' WHERE id = 'start-welcome'").run();
  await db.prepare("UPDATE lessons SET sharer = '李大華' WHERE id = 'start-practice'").run();
  await db.prepare("INSERT INTO sharer_links (name_key, sharer_name, member_sub, member_name) VALUES ('王小明', '王小明', 'demo-silver', '測試學員（銀章）')").run();
  // 標記選單：資料庫裡的分享者
  const hints = (await call<string[]>("GET", "/comments/mention-hints?q=王", { token: a })).data;
  assert.deepEqual(hints, ["王小明"]);
  assert.equal((await call("GET", "/comments/mention-hints?q=王")).status, 401);
  // 留言標記兩位分享者（全形＠也算）：只有綁定的人收到通知
  const list = (await call<CourseComment[]>("POST", "/courses/start/comments", { token: a, body: { body: "謝謝 @王小明 和＠李大華 的分享" } })).data;
  const top = list[0];
  assert.deepEqual(top.mentions, ["王小明", "李大華"]);
  assert.equal(top.canEdit, true);
  assert.equal(top.canDelete, true);
  assert.equal(top.authorCenter, "台北中心", "自己的中心用登入資料");
  const nb = (await call<Notice[]>("GET", "/notifications", { token: b })).data;
  assert.deepEqual(nb.map((n) => [n.type, n.title]), [["comment", "測試學員 在留言中提到你"]]);
  assert.equal(nb[0].link, `/comments/start?focus=${top.id}`);
  // 回覆：回覆「回覆」也掛在同一則主留言底下；被回覆的人收到通知
  const r1 = (await call<CourseComment[]>("POST", "/courses/start/comments", { token: b, body: { body: "不客氣！", parentId: top.id } })).data.find((c) => c.body === "不客氣！")!;
  assert.equal(r1.parentId, top.id);
  const r2 = (await call<CourseComment[]>("POST", "/courses/start/comments", { token: a, body: { body: "@王小明 下次見", parentId: r1.id } })).data.find((c) => c.body === "@王小明 下次見")!;
  assert.equal(r2.parentId, top.id, "只有一層");
  assert.equal((await call("POST", "/courses/start/comments", { token: a, body: { body: "x", parentId: "nope" } })).status, 404);
  const na = (await call<Notice[]>("GET", "/notifications", { token: a })).data;
  assert.deepEqual(na.map((n) => n.title), ["測試學員（銀章） 回覆了你的留言"]);
  // 回覆時又標記同一個人：被回覆的人與被標記的人是同一位只通知一次
  assert.equal((await call<Notice[]>("GET", "/notifications", { token: b })).data.length, 2);
  // 編輯：只有本人；新加的標記才通知
  assert.equal((await call("PATCH", `/comments/${top.id}`, { token: b, body: { body: "改別人的" } })).status, 403);
  const edited = (await call<CourseComment[]>("PATCH", `/comments/${top.id}`, { token: a, body: { body: "謝謝 @王小明 的分享（已修改）" } })).data.find((c) => c.id === top.id)!;
  assert.equal(edited.body, "謝謝 @王小明 的分享（已修改）");
  assert.ok(edited.editedAt);
  assert.deepEqual(edited.mentions, ["王小明"]);
  assert.equal((await call<Notice[]>("GET", "/notifications", { token: b })).data.length, 2, "舊的標記不再通知");
  // 刪除權限：別人不能刪；這門課主辦中心（台北中心）的會長可以刪；別的中心不行
  const forB = (await call<CourseComment[]>("GET", "/courses/start/comments", { token: b })).data;
  assert.equal(forB.find((c) => c.id === top.id)!.canDelete, false);
  assert.equal((await call("DELETE", `/comments/${top.id}`, { token: pres })).status, 403, "還沒設主辦中心");
  await db.prepare("UPDATE courses SET host_center_key = ? WHERE id = 'start'").bind(centerKey("台北中心")).run();
  assert.equal((await call<CourseComment[]>("GET", "/courses/start/comments", { token: pres })).data.find((c) => c.id === top.id)!.canDelete, true);
  assert.equal((await call("DELETE", `/comments/${top.id}`, { token: pres })).status, 200);
  assert.equal((await call<CourseComment[]>("GET", "/courses/start/comments", { token: admin })).data.length, 0, "主留言刪除時回覆一起刪");
});

test("留言附上影片：這門課的那一堂才存並帶出名稱；別門課或區塊不存、留言照常送出；那一堂刪掉就不顯示", async () => {
  const { call, login, db } = setup();
  const a = await login("demo-student");
  const post = async (body: string, lessonId: string) => (await call<CourseComment[]>("POST", "/courses/start/comments", { token: a, body: { body, lessonId } })).data.find((c) => c.body === body)!;
  const ok = await post("這段講得好", "start-welcome");
  assert.equal(ok.lessonId, "start-welcome");
  const title = (await db.prepare("SELECT title FROM lessons WHERE id = 'start-welcome'").first<{ title: string }>())!.title;
  assert.equal(ok.lessonTitle, title);
  assert.equal((await post("別門課的", "nope")).lessonId, undefined);
  await db.prepare("DELETE FROM lessons WHERE id = 'start-welcome'").run();
  const after = (await call<CourseComment[]>("GET", "/courses/start/comments", { token: a })).data.find((c) => c.id === ok.id)!;
  assert.equal(after.lessonId, undefined, "那一堂刪掉就不顯示");
});
