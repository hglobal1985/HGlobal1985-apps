import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 分享者改名（杜杜龍 2026-12-08）：所有教材、其他分享者、綁定、人物照一起改；只有超級管理員。
test("分享者改名：教材、其他分享者、綁定、人物照、改名紀錄一起改；一般會員不能改", async () => {
  const db = createTestDb();
  const env = { DB: db, DEMO_LOGIN: "on" } as never;
  const call = async (method: string, path: string, body?: unknown, token?: string) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: res.status, data: (await res.json()) as Record<string, unknown> };
  };
  const admin = ((await call("POST", "/auth/demo", { sub: "demo-admin" })).data as { token: string }).token;
  const student = ((await call("POST", "/auth/demo", { sub: "demo-student" })).data as { token: string }).token;
  const id = String((await call("POST", "/admin/courses", { title: "改名測試" }, admin)).data.id);
  await db.prepare("INSERT INTO lessons (id, course_id, position, title, sharer, extra_sharers, media_type) VALUES ('l1', ?, 101, 'A', 'Penny', '[]', 'demo'), ('l2', ?, 102, 'B', '王小明', '[{\"name\":\"Penny\",\"rank\":\"\",\"title\":\"\"}]', 'demo')").bind(id, id).run();
  await db.prepare("INSERT INTO sharer_photos (id, name_key, sharer_name, photo_key, cover_key) VALUES ('p1', 'penny', 'Penny', 'a.jpg', 'b.jpg')").run();
  await db.prepare("INSERT INTO sharer_links (name_key, sharer_name, member_sub, member_name) VALUES ('penny', 'Penny', 'm1', '潘妮')").run();
  assert.equal((await call("POST", "/admin/sharers/rename", { from: "Penny", to: "潘妮" }, student)).status, 403);
  const r = await call("POST", "/admin/sharers/rename", { from: "Penny", to: "潘妮" }, admin);
  assert.equal(r.status, 200);
  assert.equal(r.data.lessons, 2);
  assert.equal((await db.prepare("SELECT sharer FROM lessons WHERE id = 'l1'").first<{ sharer: string }>())!.sharer, "潘妮");
  assert.match((await db.prepare("SELECT extra_sharers FROM lessons WHERE id = 'l2'").first<{ extra_sharers: string }>())!.extra_sharers, /潘妮/);
  assert.deepEqual({ ...(await db.prepare("SELECT name_key, sharer_name FROM sharer_photos WHERE id = 'p1'").first()) }, { name_key: "潘妮", sharer_name: "潘妮" });
  assert.deepEqual({ ...(await db.prepare("SELECT name_key, sharer_name, member_sub FROM sharer_links").first()) }, { name_key: "潘妮", sharer_name: "潘妮", member_sub: "m1" });
  assert.equal((await db.prepare("SELECT new_key FROM sharer_key_moves WHERE old_key = 'penny'").first<{ new_key: string }>())!.new_key, "潘妮");
  // 合併到綁定別人的名字：擋下
  await db.prepare("INSERT INTO sharer_links (name_key, sharer_name, member_sub, member_name) VALUES ('小華', '小華', 'm2', '小華')").run();
  assert.equal((await call("POST", "/admin/sharers/rename", { from: "潘妮", to: "小華" }, admin)).status, 409);
});
