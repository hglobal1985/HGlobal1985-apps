import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { Env } from "../src/d1.ts";
import { notifyChannels } from "../src/routes/channel.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 杜杜龍 2026-12-17：頻道訂閱、檔案按讚、作者有新內容時站內通知訂閱者。
test("頻道：訂閱／取消、按讚／收回、新內容通知訂閱者（公開寫檔名、白金不寫檔名、私密不通知）", async () => {
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on" };
  const db = env.DB;
  const call = async <T = Record<string, unknown>,>(method: string, path: string, opts: { token?: string; body?: unknown } = {}) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  type St = { subs: number; subscribed: boolean; self: boolean; likes?: number; liked?: boolean };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", { body: { sub } })).data.token;
  const [desk, student] = await Promise.all([login("demo-desk"), login("demo-student")]);
  await db.prepare("INSERT INTO lockers (owner_sub, owner_name, visibility) VALUES ('demo-student', '小學生', 'public')").run();
  const add = (id: string, level: string, pending = 0) => db.prepare("INSERT INTO locker_items (id, owner_sub, folder_id, kind, name, url, level, level_pending) VALUES (?, 'demo-student', '', 'link', ?, 'https://example.com/x', ?, ?)").bind(id, `檔案${id}`, level, pending).run();
  await add("p1", "public");

  // 訪客看得到人數；訪客不能訂閱
  assert.deepEqual((await call<St>("GET", "/channel/demo-student?item=p1")).data, { subs: 0, subscribed: false, self: false, faces: [], likes: 0, liked: false });
  assert.equal((await call("POST", "/channel/demo-student/subscribe")).status, 401);
  // 自己可以訂閱自己（杜杜龍 2026-12-17）；再按一次取消
  assert.equal((await call<St>("POST", "/channel/demo-student/subscribe", { token: student })).data.subs, 1);
  assert.equal((await call<St>("POST", "/channel/demo-student/subscribe", { token: student })).data.subs, 0);
  assert.equal((await call<St>("GET", "/channel/demo-student", { token: student })).data.self, true);
  // 訂閱、按讚
  assert.deepEqual((await call<St>("POST", "/channel/demo-student/subscribe", { token: desk })).data, { subs: 1, subscribed: true, self: false, faces: [{ avatar: "", name: "" }] });
  // 訂閱者名單：訪客也看得到；登入的人看得到「我有沒有訂閱他」
  const subsList = (await call<{ list: { sub: string; name: string; subscribed: boolean; self: boolean }[] }>("GET", "/channel/demo-student/subscribers", { token: desk })).data.list;
  assert.equal(subsList.length, 1);
  assert.equal(subsList[0]!.sub, "demo-desk");
  assert.equal(subsList[0]!.self, true);
  assert.equal((await call<{ list: unknown[] }>("GET", "/channel/demo-student/subscribers")).data.list.length, 1);
  const liked = (await call<St>("POST", "/locker/items/p1/like", { token: desk })).data;
  assert.equal(liked.likes, 1);
  assert.equal(liked.liked, true);
  assert.equal(liked.subscribed, true);
  assert.equal((await call<St>("POST", "/locker/items/p1/like", { token: desk })).data.likes, 0, "再按一次＝收回");

  // 訪客也可以按讚（杜杜龍 2026-12-17）：公開與有連結的檔案可以；只累計人數；其他權限要登入
  const g1 = (await call<St>("POST", "/locker/items/p1/like", { body: { on: true } })).data;
  assert.deepEqual([g1.likes, g1.liked], [1, true]);
  assert.equal((await call<St>("POST", "/locker/items/p1/like", { token: desk })).data.likes, 2, "會員的讚和訪客的讚加在一起");
  assert.equal((await call<St>("GET", "/channel/demo-student?item=p1")).data.likes, 2);
  const g0 = (await call<St>("POST", "/locker/items/p1/like", { body: { on: false } })).data;
  assert.deepEqual([g0.likes, g0.liked], [1, false]);
  await call("POST", "/locker/items/p1/like", { body: { on: false } });
  assert.equal((await call<St>("GET", "/channel/demo-student?item=p1")).data.likes, 1, "訪客的讚不會扣成負的");
  await call("POST", "/locker/items/p1/like", { token: desk });
  await add("t1", "team");
  assert.equal((await call("POST", "/locker/items/t1/like", { body: { on: true } })).status, 401);
  await db.prepare("DELETE FROM locker_items WHERE id = 't1'").run();

  // 通知：公開寫檔名並連到檔案；等選權限的、私密的不通知；白金的不寫檔名、連到頻道
  await add("w1", "public", 1);
  await add("x1", "private");
  await notifyChannels(db);
  const notes = async () => (await db.prepare("SELECT title, body, link, cnt, type FROM notifications WHERE recipient_sub = 'demo-desk' AND type = 'channel_new'").all<{ title: string; body: string; link: string; cnt: number }>()).results;
  let n = await notes();
  assert.equal(n.length, 1);
  assert.match(n[0]!.body, /檔案p1/);
  assert.equal(n[0]!.link, "/f/p1");
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE recipient_sub = 'demo-student' AND type = 'channel_new'").first<{ n: number }>())!.n, 0, "不通知作者自己");
  await add("g1", "platinum");
  await notifyChannels(db);
  n = await notes();
  assert.equal(n.length, 1, "12 小時內併成一則");
  assert.doesNotMatch(n[0]!.body, /檔案g1/, "非公開的不寫檔名");
  assert.equal(n[0]!.link, "/people?sub=demo-student");
  assert.equal(await notifyChannels(db), 0, "通知過的不重發");
  // 取消訂閱
  assert.deepEqual((await call<St>("POST", "/channel/demo-student/subscribe", { token: desk })).data, { subs: 0, subscribed: false, self: false, faces: [] });
});

test("更換內容：連結換網址、檔案換成另一個檔案；編號不變、逐字稿清掉、別人不能換", async () => {
  const deleted: string[] = [];
  const env = { DB: createTestDb(), DEMO_LOGIN: "on", MEDIA: { delete: async (k: string) => void deleted.push(k) } } as unknown as Env;
  const db = env.DB;
  const call = async <T = Record<string, unknown>,>(method: string, path: string, opts: { token?: string; body?: unknown } = {}) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", { body: { sub } })).data.token;
  const [desk, student] = await Promise.all([login("demo-desk"), login("demo-student")]);
  await db.prepare("INSERT INTO lockers (owner_sub, owner_name, visibility) VALUES ('demo-student', '小學生', 'public')").run();
  await db.prepare("INSERT INTO locker_items (id, owner_sub, folder_id, kind, name, url, level, duration_sec) VALUES ('L1', 'demo-student', '', 'link', '影片', 'https://youtu.be/aaaaaaaaaaa', 'public', 99)").run();
  await db.prepare("INSERT INTO locker_items (id, owner_sub, folder_id, kind, name, r2_key, thumb_key, mime, bytes, level) VALUES ('F1', 'demo-student', '', 'file', '簡報.pdf', 'locker/demo-student/old.pdf', NULL, 'application/pdf', 10, 'team'), ('F2', 'demo-student', '', 'file', '新版.pptx', 'locker/demo-student/new.pptx', NULL, 'application/vnd.ms-powerpoint', 20, 'private')").run();
  await db.prepare("INSERT INTO locker_transcripts (item_id, owner_sub, member_sub, enabled, status, parts_total, note, tries, updated_at) VALUES ('L1', 'demo-student', 'demo-student', 1, 'done', 1, '', 0, '2026-12-17T00:00:00Z')").run();

  await db.prepare("INSERT INTO yt_audio_files (video_id, r2_key, bytes, seconds, mime, created_at, used_at) VALUES ('aaaaaaaaaaa', 'yt-audio/aaaaaaaaaaa.mp3', 1, 99, 'audio/mpeg', '2026-12-17T00:00:00Z', '2026-12-17T00:00:00Z')").run();
  assert.equal((await call("POST", "/locker/items/L1/replace", { token: desk, body: { url: "https://youtu.be/bbbbbbbbbbb" } })).status, 403, "別人不能換");
  assert.equal((await call("POST", "/locker/items/L1/replace", { token: student, body: { url: "javascript:alert(1)" } })).status, 400);
  assert.equal((await call("POST", "/locker/items/L1/replace", { token: student, body: { url: "https://youtu.be/bbbbbbbbbbb" } })).status, 200);
  const l = await db.prepare("SELECT url, duration_sec FROM locker_items WHERE id = 'L1'").first<{ url: string; duration_sec: number }>();
  assert.equal(l!.url, "https://youtu.be/bbbbbbbbbbb");
  assert.equal(l!.duration_sec, 99, "影片長度保留");
  assert.ok(await db.prepare("SELECT 1 AS x FROM locker_transcripts WHERE item_id = 'L1'").first(), "逐字稿與摘要絕不刪（杜杜龍 2026-12-17 永久）");
  assert.equal((await db.prepare("SELECT r2_key FROM yt_audio_files WHERE video_id = 'bbbbbbbbbbb'").first<{ r2_key: string }>())?.r2_key, "yt-audio/aaaaaaaaaaa.mp3", "舊影片綁定的聲音檔跟著登記到新影片");

  assert.equal((await call("POST", "/locker/items/F1/replace", { token: student, body: { fromId: "F2" } })).status, 200);
  const f = await db.prepare("SELECT name, r2_key, bytes, level FROM locker_items WHERE id = 'F1'").first<{ name: string; r2_key: string; bytes: number; level: string }>();
  assert.deepEqual({ ...f }, { name: "簡報.pptx", r2_key: "locker/demo-student/new.pptx", bytes: 20, level: "team" });
  assert.equal(await db.prepare("SELECT 1 AS x FROM locker_items WHERE id = 'F2'").first(), null, "暫存的新檔案那一列不留");
  assert.deepEqual(deleted, ["locker/demo-student/old.pdf"]);
});
