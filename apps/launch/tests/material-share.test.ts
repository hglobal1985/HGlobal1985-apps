import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { CourseComment, CourseDetail } from "../src/contract.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";
import { setAspectFetch } from "../src/core/reels-tune.ts";

setAspectFetch(async () => new Response("", { status: 404 }));

/**
 * 杜杜龍 2026-12-23：留言與讚以「每一筆教材」為單位。
 * 課 A（美護髮）與課 B（雅姿）各放了同一支影片（a1、b1，起訖秒數一樣）；a2＝同一支影片、不同段；課 C 用「連結區塊」帶進課 B 的區塊。
 */
async function setup() {
  const env: Env = { DB: createTestDb({ firstLesson: false }), DEMO_LOGIN: "on" };
  const db = env.DB;
  await db.prepare("INSERT INTO courses (id, title, category, status, zone, view_scope) VALUES ('ca', '美護髮', '產品', 'published', 'hglobal', 'all'), ('cb', '雅姿', '產品', 'published', 'hglobal', 'all'), ('cc', '精選清單', '產品', 'published', 'hglobal', 'all')").run();
  await db
    .prepare(
      `INSERT INTO lessons (id, course_id, title, position, media_type, media_ref, start_seconds, end_seconds, kind, sharer) VALUES
       ('a1', 'ca', '三分鐘小教室', 1, 'youtube', 'vid00000001', 60, 260, 'material', '王小美'), ('a2', 'ca', '後半段', 2, 'youtube', 'vid00000001', 260, 400, 'material', ''),
       ('bs', 'cb', '區塊', 1, 'demo', NULL, NULL, NULL, 'section', ''), ('b1', 'cb', '小教室（雅姿）', 2, 'youtube', 'vid00000001', 60, 260, 'material', '王小美'), ('b2', 'cb', '別支', 3, 'youtube', 'vid00000002', NULL, NULL, 'material', '')`,
    )
    .run();
  await db.prepare("INSERT INTO lessons (id, course_id, title, position, media_type, kind, link_block_id) VALUES ('cs', 'cc', '連結區塊', 1, 'demo', 'section', 'bs')").run();
  const call = async <T,>(method: string, path: string, o: { token?: string; body?: unknown; guest?: string } = {}) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(o.token ? { authorization: `Bearer ${o.token}` } : {}), ...(o.guest ? { "x-guest-id": o.guest } : {}) }, body: o.body === undefined ? undefined : JSON.stringify(o.body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", { body: { sub } })).data.token;
  const list = async (path: string, token?: string) => (await call<CourseComment[]>("GET", path, { token })).data;
  return { env, db, call, login, list };
}

test("留言：同一支影片同一段放在兩門課＝共用；不同段各自獨立；課程頁看到全部並標出是哪一筆", async () => {
  const { call, login, list } = await setup();
  const t = await login("demo-student");
  const say = (course: string, body: Record<string, unknown>) => call<CourseComment[]>("POST", `/courses/${course}/comments`, { token: t, body });
  assert.equal((await say("ca", { body: "在美護髮留的", lessonId: "a1", at: 95 })).status, 200);
  await say("ca", { body: "後半段留的", lessonId: "a2", at: 300.7 });
  await say("cb", { body: "整門課的" });
  await say("cb", { body: "別支影片", lessonId: "b2", at: 2 });
  // 短影音（只看一筆教材）
  assert.deepEqual((await list("/courses/ca/comments?lesson=a1")).map((c) => c.body), ["在美護髮留的"]);
  const inB = await list("/courses/cb/comments?lesson=b1");
  assert.deepEqual(inB.map((c) => [c.body, c.lessonId, c.lessonTitle, c.atSec]), [["在美護髮留的", "b1", "小教室（雅姿）", 35]], "同一批留言，標題與跳轉換成這門課的那一筆；秒數從教材開頭算");
  assert.deepEqual((await list("/courses/ca/comments?lesson=a2")).map((c) => [c.body, c.atSec]), [["後半段留的", 40]], "不同段＝各自獨立");
  // 課程頁最下面：這門課全部教材＋整門課程
  assert.deepEqual((await list("/courses/cb/comments")).map((c) => [c.body, c.lessonTitle, c.whole ?? false, c.atSec ?? null]), [["別支影片", "別支", false, null], ["整門課的", undefined, true, null], ["在美護髮留的", "小教室（雅姿）", false, 35]]);
  assert.deepEqual((await list("/courses/ca/comments")).map((c) => c.body), ["後半段留的", "在美護髮留的"], "別門課的整門留言、別支影片不會混進來");
  // 連結區塊帶進來的教材：留言也看得到；在連結的那一頁留言，原本那門課也看得到
  assert.deepEqual((await list("/courses/cc/comments")).map((c) => c.lessonId), ["b2", "b1"]);
  await say("cc", { body: "從清單留的", lessonId: "b2" });
  assert.equal((await list("/courses/cb/comments"))[0]?.body, "從清單留的");
});

test("留言：回覆跟著主留言的教材；共用的留言在另一門課也能回覆；刪教材後留言還在", async () => {
  const { db, call, login, list } = await setup();
  const t = await login("demo-student");
  await call("POST", "/courses/ca/comments", { token: t, body: { body: "主留言", lessonId: "a1" } });
  const main = (await list("/courses/cb/comments"))[0]!;
  const r = await call<CourseComment[]>("POST", "/courses/cb/comments?lesson=b1", { token: t, body: { body: "回覆", parentId: main.id, lessonId: "b2" } });
  assert.deepEqual(r.data.map((c) => [c.body, c.lessonId]), [["回覆", "b1"], ["主留言", "b1"]], "回覆不管當下在播哪一支，一律跟主留言同一筆");
  assert.equal((await call("POST", "/courses/cc/comments", { token: t, body: { body: "亂回", parentId: "nope" } })).status, 404);
  // 編輯：回傳正在看的那一份清單
  const mine = await call<CourseComment[]>("PATCH", `/comments/${main.id}?course=cb&lesson=b1`, { token: t, body: { body: "主留言改" } });
  assert.deepEqual(mine.data.map((c) => c.body), ["回覆", "主留言改"]);
  // 刪掉美護髮的那一筆：留言與讚搬到雅姿那一筆
  await call("POST", "/lessons/a1/like", { token: t, body: { on: true } });
  await call("POST", "/lessons/a1/like", { body: { on: true } });
  await db.prepare("DELETE FROM lessons WHERE id = 'a1'").run();
  assert.equal((await list("/courses/cb/comments?lesson=b1")).length, 2);
  assert.equal((await list("/courses/ca/comments")).length, 0);
  const d = (await call<CourseDetail>("GET", "/courses/cb", { token: t })).data.lessons.find((l) => l.id === "b1")!;
  assert.deepEqual([d.likes, d.liked], [2, true], "會員一個、訪客一個都還在");
  // 最後一筆也刪掉：留言留在課程頁（畫面標「教材已移除」）
  await db.prepare("DELETE FROM lessons WHERE id = 'b1'").run();
  const left = await list("/courses/cb/comments");
  assert.deepEqual(left.map((c) => [c.lessonId, c.whole]), [[undefined, undefined], [undefined, undefined]]);
});

test("刪除整門課：同一支影片別門課還有的，留言與讚搬過去；只有這門課有的才一起刪", async () => {
  const { db, call, login, list } = await setup();
  const t = await login("demo-student");
  const admin = await login("demo-admin");
  await call("POST", "/courses/ca/comments", { token: t, body: { body: "共用", lessonId: "a1" } });
  await call("POST", "/courses/ca/comments", { token: t, body: { body: "只有這裡", lessonId: "a2" } });
  assert.equal((await call<{ comments: number }>("GET", "/admin/courses/ca/delete-impact", { token: admin })).data.comments, 1);
  assert.equal((await call("DELETE", "/admin/courses/ca", { token: admin })).status, 200);
  assert.deepEqual((await list("/courses/cb/comments")).map((c) => c.body), ["共用"]);
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM course_comments").first<{ n: number }>())?.n, 1);
});

test("讚：課程頁與短影音同一個數字；同一筆教材一位會員最多一個讚，在哪裡都收得回", async () => {
  const { db, call, login } = await setup();
  const t = await login("demo-student");
  type L = { on: boolean; likes: number; ids: string[] };
  const a = (await call<L>("POST", "/lessons/a1/like", { token: t, body: { on: true } })).data;
  assert.deepEqual([a.on, a.likes, a.ids], [true, 1, ["a1", "b1"]]);
  assert.equal((await call<L>("POST", "/lessons/b1/like", { token: t, body: { on: true } })).data.likes, 1, "在另一門課再按還是一個");
  assert.equal((await call<L>("POST", "/reels/like", { body: { id: "b1", on: true } })).data.likes, 2, "訪客在短影音按的加在一起");
  const less = (await call<CourseDetail>("GET", "/courses/ca", { token: t })).data.lessons;
  assert.deepEqual(less.map((l) => [l.id, l.likes, l.liked]), [["a1", 2, true], ["a2", undefined, undefined]]);
  assert.deepEqual((await call<CourseDetail>("GET", "/courses/cc")).data.lessons.map((l) => [l.id, l.likes, l.liked]), [["cs", undefined, undefined], ["b1", 2, undefined], ["b2", undefined, undefined]], "連結區塊也帶出讚數");
  const feed = (await call<{ items: { id: string; likes: number; liked: boolean; comments: number }[] }>("GET", "/reels/feed", { token: t })).data.items;
  assert.deepEqual(feed.filter((x) => x.id === "b1" || x.id === "a2").map((x) => [x.id, x.likes, x.liked]).sort(), [["a2", 0, false], ["b1", 2, true]]);
  assert.deepEqual([(await call<L>("POST", "/lessons/b1/like", { token: t, body: { on: false } })).data].map((x) => [x.on, x.likes]), [[false, 1]], "在 b1 收回在 a1 按的");
  assert.equal((await call<L>("POST", "/lessons/a1/like", { body: { on: false } })).data.likes, 0, "訪客的讚在另一門課也收得回");
  assert.equal((await call<L>("POST", "/lessons/a1/like", { body: { on: false } })).data.likes, 0, "不會變成負的");
  assert.equal((await call("POST", "/lessons/bs/like", { token: t, body: { on: true } })).status, 404, "區塊標題不能按讚");
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM reel_events WHERE kind = 'like'").first<{ n: number }>())?.n, 0, "課程頁按的不算進短影音成效");
});

test("短影音的留言數＝這一筆教材的留言數（同一支影片共用）", async () => {
  const { call, login } = await setup();
  const t = await login("demo-student");
  await call("POST", "/courses/ca/comments", { token: t, body: { body: "一", lessonId: "a1" } });
  await call("POST", "/courses/ca/comments", { token: t, body: { body: "整門" } });
  const items = (await call<{ items: { id: string; comments: number }[] }>("GET", "/reels/feed")).data.items;
  const n = Object.fromEntries(items.map((x) => [x.id, x.comments]));
  for (const [id, want] of [["a1", 1], ["b1", 1], ["a2", 0], ["b2", 0]] as const) if (id in n) assert.equal(n[id], want, id);
});

test("置頂：分享者與管理員可以，一筆教材最多一則；分享者標籤；分享者收到留言通知只合併成一則", async () => {
  const { db, call, login, list } = await setup();
  const t = await login("demo-student");
  const sharer = await login("demo-silver");
  const admin = await login("demo-admin");
  await db.prepare("INSERT INTO sharer_links (name_key, sharer_name, member_sub, member_name) VALUES ('王小美', '王小美', 'demo-silver', '王小美')").run();
  for (const body of ["第一則", "第二則"]) await call("POST", "/courses/ca/comments", { token: t, body: { body, lessonId: "a1" } });
  await call("POST", "/courses/cb/comments", { token: sharer, body: { body: "我是分享者", lessonId: "b1" } });
  const all = await list("/courses/ca/comments", sharer);
  assert.deepEqual(all.map((c) => [c.body, !!c.bySharer, !!c.canPin]), [["我是分享者", true, true], ["第二則", false, true], ["第一則", false, true]]);
  assert.ok((await list("/courses/ca/comments", t)).every((c) => !c.canPin), "一般學員不能置頂");
  const id = (b: string) => all.find((c) => c.body === b)!.id;
  assert.equal((await call("POST", `/comments/${id("第一則")}/pin`, { token: t, body: { on: true } })).status, 403);
  const p = await call<CourseComment[]>("POST", `/comments/${id("第一則")}/pin?course=ca&lesson=a1`, { token: sharer, body: { on: true } });
  assert.deepEqual(p.data.map((c) => [c.body, !!c.pinned]), [["第一則", true], ["我是分享者", false], ["第二則", false]]);
  await call("POST", `/comments/${id("第二則")}/pin`, { token: admin, body: { on: true } });
  assert.deepEqual((await list("/courses/cb/comments?lesson=b1")).filter((c) => c.pinned).map((c) => c.body), ["第二則"], "置頂新的，舊的自動取消");
  await call("POST", `/comments/${id("第二則")}/pin`, { token: sharer, body: { on: false } });
  assert.ok((await list("/courses/cb/comments")).every((c) => !c.pinned));
  // 通知：兩則留言併成一則、自己留言不通知；有 @ 到分享者時只有「提到你」那一則
  const notes = async () => (await db.prepare("SELECT title, cnt FROM notifications WHERE recipient_sub = 'demo-silver' AND type = 'comment' ORDER BY created_at").all<{ title: string; cnt: number }>()).results;
  assert.deepEqual((await notes()).map((n) => [/在你分享的教材留言$/.test(n.title), n.cnt]), [[true, 2]]);
  await call("POST", "/courses/ca/comments", { token: t, body: { body: "@王小美 請問", lessonId: "a1" } });
  const after = await notes();
  assert.deepEqual([after.length, after.filter((n) => n.title.endsWith("提到你")).length, after.find((n) => !n.title.endsWith("提到你"))?.cnt], [2, 1, 2]);
});

test("留言的時間點：教材後來改短、落在外面就不顯示時間", async () => {
  const { db, call, login, list } = await setup();
  await call("POST", "/courses/ca/comments", { token: await login("demo-student"), body: { body: "這一段", lessonId: "a2", at: 380 } });
  assert.equal((await list("/courses/ca/comments"))[0]?.atSec, 120);
  await db.prepare("UPDATE lessons SET end_seconds = 300 WHERE id = 'a2'").run();
  const [c] = await list("/courses/ca/comments");
  assert.deepEqual([c?.lessonId, c?.atSec], ["a2", undefined]);
});

test("我說讚的教材：只列自己按過的、最近按的在最上面；收回就不見", async () => {
  const { db, call, login } = await setup();
  const t = await login("demo-student");
  await call("POST", "/lessons/a1/like", { token: t, body: { on: true } });
  await db.prepare("UPDATE lesson_likes SET created_at = '2026-01-01T00:00:00.000Z'").run();
  await call("POST", "/lessons/b2/like", { token: t, body: { on: true } });
  await call("POST", "/lessons/a2/like", { token: await login("demo-silver"), body: { on: true } });
  const mine = async () => (await call<{ id: string; courseTitle: string }[]>("GET", "/my/likes", { token: t })).data.map((x) => [x.id, x.courseTitle]);
  assert.deepEqual(await mine(), [["b2", "雅姿"], ["a1", "美護髮"]]);
  // 在另一門課收回同一支影片的讚，這裡也不見
  await call("POST", "/lessons/b1/like", { token: t, body: { on: false } });
  assert.deepEqual(await mine(), [["b2", "雅姿"]]);
  assert.equal((await call("GET", "/my/likes")).status, 401);
});
