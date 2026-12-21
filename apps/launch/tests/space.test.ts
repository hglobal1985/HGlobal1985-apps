import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { DEFAULT_SPACE_SETTINGS, cleanSpaceSettings, type SpaceFeed } from "../src/contract.ts";
import { interestOf, rankFeed, seeded, signalsFrom, type SpaceFeat } from "../src/core/space.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 杜杜龍 2026-12-21：同頻空間——只放 LINE 雲頻道內容的動態牆與推薦演算法。
const NOW = Date.parse("2026-12-21T00:00:00Z");
const feat = (id: string, owner: string, kind = "image", daysAgo = 1, likes = 0): SpaceFeat => ({ id, owner, kind, brands: [], createdAt: NOW - daysAgo * 86400_000, likes, views: 0 });

test("同頻空間演算法：按讚的上傳者往前、不感興趣的不出現、看過的排最後、同一人不連續太多", () => {
  const s = { ...DEFAULT_SPACE_SETTINGS, explorePct: 0 };
  const items = [feat("a1", "A"), feat("a2", "A"), feat("b1", "B"), feat("b2", "B"), feat("c1", "C", "video", 0)];
  const feats = new Map(items.map((x) => [x.id, x]));
  // 沒有任何訊號：新鮮的在前（c1 今天上傳）
  assert.equal(rankFeed(s, items, new Map(), { now: NOW, rand: seeded(1), hidden: new Set(), seen: new Set() })[0], "c1");
  // 按讚 B 的內容 → B 的其他內容排前面
  const interest = interestOf(s, signalsFrom(s, { likes: [{ id: "b1", at: NOW }], saves: [], hides: [], dwells: [], opens: [] }), feats, NOW);
  const order = rankFeed(s, items, interest, { now: NOW, rand: seeded(1), hidden: new Set(["a1"]), seen: new Set(["b2"]) });
  assert.equal(order[0], "b1");
  assert.ok(!order.includes("a1"), "不感興趣的不出現");
  assert.equal(order[order.length - 1], "b2", "最近看過的排最後");
  // 停留：夠久加分、滑過扣分
  const sg = signalsFrom(s, { likes: [], saves: [], hides: [], opens: [], dwells: [{ id: "a1", at: NOW, sec: 60 }, { id: "b1", at: NOW, sec: 0.5 }] });
  assert.deepEqual(sg.map((x) => x.w), [s.wDwell, -s.wSkip]);
  // 半衰期：30 天前的讚只剩一半
  const old = interestOf(s, [{ id: "a1", at: NOW - 30 * 86400_000, w: 4 }], feats, NOW);
  assert.equal(Math.round(old.get("o:A")! * 100) / 100, 2);
  // 同一位上傳者最多連續 1 則
  const many = [feat("x1", "X", "image", 0), feat("x2", "X", "image", 0), feat("x3", "X", "image", 0), feat("y1", "Y", "image", 5)];
  const r = rankFeed({ ...s, maxSameOwner: 1 }, many, new Map(), { now: NOW, rand: seeded(2), hidden: new Set(), seen: new Set() });
  assert.deepEqual(r.slice(0, 3), ["x1", "y1", "x2"]);
  // 類型多樣性：同一種類型最多連續 2 則，照片再多也會穿插其他類型
  const mix = [...Array.from({ length: 6 }, (_, i) => feat(`i${i}`, `O${i}`, "image", 0)), feat("v1", "P", "video", 3), feat("f1", "Q", "file", 3), feat("l1", "R", "link", 3)];
  const mixed = rankFeed({ ...s, maxSameKind: 2, wKindMix: 0 }, mix, new Map(), { now: NOW, rand: seeded(3), hidden: new Set(), seen: new Set() });
  const kinds = mixed.map((id) => mix.find((x) => x.id === id)!.kind);
  assert.deepEqual(kinds.slice(0, 2), ["image", "image"]);
  assert.notEqual(kinds[2], "image", "連續兩張照片後換別的類型");
  // 少見類型加分：簡報只有一則也排得到前面
  assert.equal(rankFeed({ ...s, wKindMix: 5 }, mix, new Map(), { now: NOW, rand: seeded(3), hidden: new Set(), seen: new Set() })[0] !== "i0", true);
  // 設定整理：超出範圍拉回、缺的用預設
  assert.equal(cleanSpaceSettings({ wLike: 999, pageSize: "8" }).wLike, 50);
  assert.equal(cleanSpaceSettings({ pageSize: "8" }).pageSize, 8);
  assert.equal(cleanSpaceSettings(null).wSave, DEFAULT_SPACE_SETTINGS.wSave);
});

test("同頻空間網址：只列看得到的雲頻道內容、按讚收藏不感興趣、行為紀錄、設定只限超級管理員", async () => {
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on" };
  const db = env.DB;
  const call = async <T = Record<string, unknown>,>(method: string, path: string, opts: { token?: string; body?: unknown } = {}) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", { body: { sub } })).data.token;
  const [desk, student, admin] = await Promise.all([login("demo-desk"), login("demo-student"), login("demo-admin")]);
  await db.prepare("INSERT INTO lockers (owner_sub, owner_name, visibility) VALUES ('demo-student', '小學生', 'public')").run();
  await db.prepare("INSERT INTO locker_folders (id, owner_sub, parent_id, name, slug, level) VALUES ('fp', 'demo-student', '', '私密夾', 'fp', 'private')").run();
  const add = (id: string, level: string, folder = "", kind = "link", owner = "demo-student") => db.prepare("INSERT INTO locker_items (id, owner_sub, folder_id, kind, name, url, level) VALUES (?, ?, ?, ?, ?, 'https://example.com/x', ?)").bind(id, owner, folder, kind, `檔案${id}`, level).run();
  await add("p1", "public");
  await add("p2", "public", "", "image");
  await add("x1", "private");
  await add("f1", "public", "fp");
  await add("c1", "public", "chat-1");
  await add("fm", "public", "", "link", "fm-library");

  const guest = (await call<SpaceFeed>("GET", "/space/feed")).data;
  assert.deepEqual(guest.items.map((x) => x.id).sort(), ["p1", "p2"], "訪客只看到公開的雲頻道內容；不含私密、走不進去的資料夾、聊天檔案、檔案總管");
  assert.equal(guest.total, 2);
  const own = (await call<SpaceFeed>("GET", "/space/feed", { token: student })).data;
  assert.deepEqual(own.items.map((x) => x.id).sort(), ["f1", "p1", "p2", "x1"], "主人看得到自己的私密內容");
  // YouTube 連結沒有自己的縮圖時，牆上用 YouTube 縮圖（和檔案頁一樣）
  await db.prepare("INSERT INTO locker_items (id, owner_sub, folder_id, kind, name, url, level) VALUES ('yt', 'demo-student', '', 'link', 'YT', 'https://youtu.be/dQw4w9WgXcQ', 'private')").run();
  const ytCard = (await call<SpaceFeed>("GET", "/space/feed", { token: student })).data.items.find((x) => x.id === "yt");
  assert.equal(ytCard?.thumbUrl, "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg");
  await db.prepare("DELETE FROM locker_items WHERE id = 'yt'").run();

  assert.equal((await call("POST", "/space/like", { body: { id: "p1" } })).status, 401);
  assert.equal((await call("POST", "/space/like", { token: desk, body: { id: "x1" } })).status, 404, "看不到的不能按讚");
  assert.deepEqual((await call("POST", "/space/like", { token: desk, body: { id: "p1" } })).data, { id: "p1", on: true, likes: 1 });
  assert.equal((await call("POST", "/space/save", { token: desk, body: { id: "p2" } })).status, 404, "收藏改成加到我的清單，舊網址已拿掉");
  const mine = (await call<SpaceFeed>("GET", "/space/feed", { token: desk })).data.items;
  assert.equal(mine.find((x) => x.id === "p1")?.liked, true);
  await call("POST", "/space/hide", { token: desk, body: { id: "p2" } });
  assert.deepEqual((await call<SpaceFeed>("GET", "/space/feed", { token: desk })).data.items.map((x) => x.id), ["p1"], "不感興趣的不再出現");

  assert.equal((await call<{ saved: number }>("POST", "/space/event", { token: desk, body: { events: [{ id: "p1", kind: "dwell", sec: 12 }, { id: "p1", kind: "impression" }, { id: "p1", kind: "like" }, { id: "bad id!", kind: "dwell" }] } })).data.saved, 2);
  assert.equal((await call<{ saved: number }>("POST", "/space/event", { body: { events: [{ id: "p1", kind: "dwell", sec: 3 }] } })).data.saved, 0, "訪客不記錄");

  assert.equal((await call("GET", "/admin/space-settings", { token: student })).status, 403);
  const put = await call<{ settings: { pageSize: number } }>("PUT", "/admin/space-settings", { token: admin, body: { settings: { pageSize: 1 } } });
  assert.equal(put.data.settings.pageSize, 4, "超出範圍拉回最小值");
  // 每頁 4 則時可以往下翻
  for (let i = 0; i < 6; i++) await add(`n${i}`, "public");
  const p1 = (await call<SpaceFeed>("GET", "/space/feed")).data;
  assert.equal(p1.items.length, 4);
  assert.ok(p1.cursor);
  // 一路翻到底：全部看得到的都出現、不重複（不再只取最新 1500 則）
  const seen: string[] = p1.items.map((x) => x.id);
  let cur: string | null = p1.cursor;
  while (cur) {
    const pg: SpaceFeed = (await call<SpaceFeed>("GET", `/space/feed?cursor=${cur}`)).data;
    seen.push(...pg.items.map((x) => x.id));
    cur = pg.cursor;
  }
  assert.equal(new Set(seen).size, seen.length, "翻頁不重複");
  assert.equal(seen.length, p1.total, "翻到底＝全部內容");
});
