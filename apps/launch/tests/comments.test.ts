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

test("留言板：檢舉通知總部一次；封鎖後看不到對方；管理員可隱藏；本人可刪除", async () => {
  const { call, login } = setup();
  const [admin, a, b] = await Promise.all(["demo-admin", "demo-student", "demo-silver"].map(login));
  assert.equal((await call("GET", "/courses/start/comments")).status, 200, "訪客也看得到（杜杜龍 2026-12-10 全面開放）");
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
  assert.equal((await call("GET", "/comments/mention-hints?q=王")).status, 200, "訪客也可以 @ 標記");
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
  // 留言者是綁定的分享者：帶出分享者名字（畫面點名字冒「認識他」，杜杜龍 2026-12-10）；沒綁定的沒有
  assert.equal(r1.authorSharer, "王小明");
  assert.equal(top.authorSharer, undefined);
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

test("留言板全面開放訪客（杜杜龍 2026-12-10）：訪客可看、可留言（不需審查）、只能改刪自己的；被回覆不通知訪客；同一個網路有頻率限制", async () => {
  const { call, login, db } = setup();
  const env2 = { DB: db, DEMO_LOGIN: "on" } as Env;
  const guestCall = async <T = Record<string, unknown>,>(method: string, path: string, guest: string, body?: unknown, ip = "1.2.3.4") => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", "x-guest-id": guest, "cf-connecting-ip": ip }, body: body === undefined ? undefined : JSON.stringify(body) }), env2);
    return { status: res.status, data: (await res.json()) as T };
  };
  const g1 = "guest-aaaaaaaaaaaaaaaa";
  const g2 = "guest-bbbbbbbbbbbbbbbb";
  // 沒有訪客編號：請他重新整理
  assert.equal((await call("POST", "/courses/start/comments", { body: { body: "x" } })).status, 401);
  const list = (await guestCall<CourseComment[]>("POST", "/courses/start/comments", g1, { body: "訪客的心得", guestName: "小美" })).data;
  const mine = list.find((c) => c.body === "訪客的心得")!;
  assert.equal(mine.authorName, "小美");
  assert.equal(mine.guest, true);
  assert.equal(mine.mine, true);
  assert.equal(mine.canEdit, true);
  // 沒填稱呼＝「訪客」
  assert.equal((await guestCall<CourseComment[]>("POST", "/courses/start/comments", g2, { body: "第二位訪客" })).data.find((c) => c.body === "第二位訪客")!.authorName, "訪客");
  // 別的訪客、會員看得到，但不是自己的
  const forG2 = (await guestCall<CourseComment[]>("GET", "/courses/start/comments", g2)).data.find((c) => c.id === mine.id)!;
  assert.equal(forG2.mine, false);
  assert.equal(forG2.canEdit, false);
  const a = await login("demo-student");
  assert.equal((await call<CourseComment[]>("GET", "/courses/start/comments", { token: a })).data.find((c) => c.id === mine.id)!.guest, true);
  // 只能改刪自己的
  assert.equal((await guestCall("PATCH", `/comments/${mine.id}`, g2, { body: "改別人的" })).status, 403);
  assert.equal((await guestCall<CourseComment[]>("PATCH", `/comments/${mine.id}`, g1, { body: "訪客的心得（改）" })).data.find((c) => c.id === mine.id)!.body, "訪客的心得（改）");
  // 會員回覆訪客：不通知（訪客沒有通知頁）；訪客回覆會員：會員收到「小美（訪客） 回覆了你的留言」
  await call("POST", "/courses/start/comments", { token: a, body: { body: "歡迎！", parentId: mine.id } });
  const memberTop = (await call<CourseComment[]>("POST", "/courses/start/comments", { token: a, body: { body: "會員的留言" } })).data.find((c) => c.body === "會員的留言")!;
  await guestCall("POST", "/courses/start/comments", g1, { body: "謝謝", parentId: memberTop.id, guestName: "小美" });
  assert.deepEqual((await call<Notice[]>("GET", "/notifications", { token: a })).data.map((n) => n.title), ["小美（訪客） 回覆了你的留言"]);
  // 訪客不能檢舉、封鎖（要登入）
  assert.equal((await guestCall("POST", `/comments/${memberTop.id}/report`, g1, {})).status, 401);
  // 刪除自己的
  assert.equal((await guestCall("DELETE", `/comments/${mine.id}`, g2)).status, 403);
  assert.equal((await guestCall("DELETE", `/comments/${mine.id}`, g1)).status, 200);
  // 同一個網路換訪客編號也算：10 分鐘最多 10 則
  for (let i = 0; i < 7; i++) assert.equal((await guestCall("POST", "/courses/talk/comments", `guest-${String(i).padStart(16, "x")}`, { body: `洗版 ${i}` }, "9.9.9.9")).status, 200);
  for (let i = 7; i < 10; i++) await guestCall("POST", "/courses/talk/comments", `guest-${String(i).padStart(16, "x")}`, { body: `洗版 ${i}` }, "9.9.9.9");
  assert.equal((await guestCall("POST", "/courses/talk/comments", "guest-zzzzzzzzzzzzzzzz", { body: "太多了" }, "9.9.9.9")).status, 429);
  assert.equal((await guestCall("POST", "/courses/talk/comments", "guest-yyyyyyyyyyyyyyyy", { body: "別的網路" }, "8.8.8.8")).status, 200);
});

test("留言按讚（杜杜龍 2026-12-10）：會員、訪客都能按讚，每人一次、可收回；刪除留言連讚一起刪", async () => {
  const { call, login, db } = setup();
  const env2 = { DB: db, DEMO_LOGIN: "on" } as Env;
  const guestCall = async <T = Record<string, unknown>,>(method: string, path: string, body?: unknown) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", "x-guest-id": "guest-cccccccccccccccc", "cf-connecting-ip": "5.6.7.8" }, body: body === undefined ? undefined : JSON.stringify(body) }), env2);
    return { status: res.status, data: (await res.json()) as T };
  };
  const [a, b] = await Promise.all(["demo-admin", "demo-silver"].map(login));
  const id = (await call<CourseComment[]>("POST", "/courses/start/comments", { token: a, body: { body: "按讚測試" } })).data.find((c) => c.body === "按讚測試")!.id;
  const one = async (token?: string) => (token ? (await call<CourseComment[]>("GET", "/courses/start/comments", { token })).data : (await guestCall<CourseComment[]>("GET", "/courses/start/comments")).data).find((c) => c.id === id)!;
  assert.deepEqual([(await one(a)).likes, (await one(a)).liked], [0, false]);
  assert.deepEqual((await call("POST", `/comments/${id}/like`, { token: b, body: { like: true } })).data, { liked: true, likes: 1 });
  assert.deepEqual((await call("POST", `/comments/${id}/like`, { token: b, body: { like: true } })).data, { liked: true, likes: 1 }, "重複按不重複算");
  assert.deepEqual((await guestCall("POST", `/comments/${id}/like`, { like: true })).data, { liked: true, likes: 2 }, "訪客也可以按讚");
  assert.equal((await one(b)).liked, true);
  assert.equal((await one(a)).liked, false, "別人按的不算我按的");
  assert.equal((await one()).liked, true, "訪客看到自己按過");
  assert.deepEqual((await call("POST", `/comments/${id}/like`, { token: b, body: { like: false } })).data, { liked: false, likes: 1 }, "收回");
  assert.equal((await call("POST", "/comments/nope/like", { token: b, body: { like: true } })).status, 404);
  await call("DELETE", `/comments/${id}`, { token: a });
  const left = await db.prepare("SELECT COUNT(*) AS n FROM comment_likes WHERE comment_id = ?").bind(id).first<{ n: number }>();
  assert.equal(left?.n, 0, "刪除留言連讚一起刪");
});
