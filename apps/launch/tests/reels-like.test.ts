import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";
import { setAspectFetch } from "../src/core/reels-tune.ts";

// 不連外：查 YouTube 寬高比一律查不到。
setAspectFetch(async () => new Response("", { status: 404 }));

// 杜杜龍 2026-12-22：首頁短影音讓訪客也可以按讚（只累計人數，不記是誰）；讚數＝會員＋訪客；試看無視權限（YouTube 直接給影片編號）。
test("短影音：訪客按讚只累計人數、不會扣成負的，會員與訪客的讚加在一起", async () => {
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on" };
  const db = env.DB;
  const call = async <T = Record<string, unknown>,>(method: string, path: string, opts: { token?: string; body?: unknown } = {}) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  await db.prepare("INSERT INTO courses (id, title, category, status, zone, view_scope) VALUES ('rc1', '短影音課', '事業', 'published', 'hglobal', 'members')").run();
  await db.prepare("INSERT INTO lessons (id, course_id, title, position, media_type, media_ref) VALUES ('rl1', 'rc1', '第一堂', 1, 'youtube', 'abcdefghijk')").run();
  type L = { id: string; on: boolean; likes: number; ids: string[] };
  // 只限會員瀏覽的課，訪客也看得到、可以試看
  const feed = (await call<{ items: { id: string; playable: boolean; youtubeId: string | null }[] }>("GET", "/reels/feed")).data;
  assert.equal(feed.items[0]?.id, "rl1");
  assert.equal(feed.items[0]?.playable, true);
  assert.equal(feed.items[0]?.youtubeId, "abcdefghijk");
  assert.equal((await call("POST", "/reels/like", { body: { id: "rl1" } })).status, 400, "訪客要帶 on");
  assert.deepEqual((await call<L>("POST", "/reels/like", { body: { id: "rl1", on: true } })).data, { id: "rl1", on: true, likes: 1, ids: ["rl1"] });
  assert.equal((await call<L>("POST", "/reels/like", { body: { id: "rl1", on: true } })).data.likes, 2, "另一位訪客");
  const token = (await call<{ token: string }>("POST", "/auth/demo", { body: { sub: "demo-student" } })).data.token;
  assert.equal((await call<L>("POST", "/reels/like", { token, body: { id: "rl1" } })).data.likes, 3, "會員的讚和訪客的讚加在一起");
  assert.equal((await call<L>("POST", "/reels/like", { body: { id: "rl1", on: false } })).data.likes, 2);
  await call("POST", "/reels/like", { body: { id: "rl1", on: false } });
  assert.equal((await call<L>("POST", "/reels/like", { body: { id: "rl1", on: false } })).data.likes, 1, "訪客的讚不會扣成負的");
  assert.equal((await call<{ items: { likes: number }[] }>("GET", "/reels/feed")).data.items[0]?.likes, 1);
  assert.equal((await call("POST", "/reels/like", { body: { id: "nope", on: true } })).status, 404);
});

// 杜杜龍 2026-12-22：短影音播放滿 3 秒算一次觀看（訪客也算），加到課程點閱數（page_views kind='course'）。
test("短影音：觀看次數算在這一支教材（也加到課程點閱數），訪客也算；訪客其他行為不記", async () => {
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on" };
  const db = env.DB;
  const post = async (body: unknown, token?: string) => (await handleApi(new Request("https://learn.test/api/v2/reels/event", { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }), env)).json() as Promise<{ saved: number; viewed: number }>;
  await db.prepare("INSERT INTO courses (id, title, category, status, zone) VALUES ('vc1', '課', '事業', 'published', 'amway_brand'), ('vc2', '別區', '事業', 'published', 'other')").run();
  await db.prepare("INSERT INTO lessons (id, course_id, title, position, media_type, media_ref) VALUES ('vl1', 'vc1', '一', 1, 'youtube', 'aaaaaaaaaaa'), ('vl2', 'vc2', '二', 1, 'youtube', 'bbbbbbbbbbb')").run();
  const g = await post({ events: [{ id: "vl1", kind: "view" }, { id: "vl1", kind: "dwell", sec: 5 }, { id: "vl2", kind: "view" }] });
  assert.deepEqual([g.saved, g.viewed], [0, 1], "訪客：只算觀看；不是四大專區的課不算");
  const token = ((await (await handleApi(new Request("https://learn.test/api/v2/auth/demo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sub: "demo-student" }) }), env)).json()) as { token: string }).token;
  const m = await post({ events: [{ id: "vl1", kind: "view" }, { id: "vl1", kind: "impression" }] }, token);
  assert.deepEqual([m.saved, m.viewed], [1, 1]);
  const row = await db.prepare("SELECT total FROM page_views WHERE kind = 'course' AND key = 'vc1'").first<{ total: number }>();
  assert.equal(row?.total, 2);
  const feed = (await (await handleApi(new Request("https://learn.test/api/v2/reels/feed"), env)).json()) as { items: { id: string; views: number }[] };
  assert.equal(feed.items.find((x) => x.id === "vl1")?.views, 2, "這一支教材自己的觀看次數（真實數字，不加 688）");
  // 同一門課另一支教材：各算各的（杜杜龍 2026-12-22：同一個影片切成好幾個教材時以教材統計）。
  await db.prepare("INSERT INTO lessons (id, course_id, title, position, media_type, media_ref) VALUES ('vl3', 'vc1', '三', 2, 'youtube', 'aaaaaaaaaaa')").run();
  await (await handleApi(new Request("https://learn.test/api/v2/lesson-views/vl3", { method: "POST" }), env)).json();
  const feed2 = (await (await handleApi(new Request("https://learn.test/api/v2/reels/feed"), env)).json()) as { items: { id: string; views: number; subs: number }[] };
  assert.deepEqual([feed2.items.find((x) => x.id === "vl1")?.views, feed2.items.find((x) => x.id === "vl3")?.views], [2, 1], "課程頁播放也算進那一支教材");
  assert.equal(feed2.items.find((x) => x.id === "vl1")?.subs, 0, "訂閱人數是真實數字");
});
