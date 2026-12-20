import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { clearFounderMemo } from "../src/core/founder.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 杜杜龍 2026-12-18：長按縮圖多選後的整批操作——整批改誰看得到、整批刪除（整批搬移沿用原本的 /locker/items/move）。
type R2Bucket = NonNullable<Env["MEDIA"]>;
function memR2(): R2Bucket & { _keys(): string[] } {
  const m = new Map<string, Uint8Array>();
  return {
    put: async (k: string, v: ArrayBuffer | Uint8Array) => void m.set(k, new Uint8Array(v as ArrayBuffer)),
    get: async () => null,
    head: async (k: string) => (m.has(k) ? { size: m.get(k)!.byteLength } : null),
    delete: async (k: string) => void m.delete(k),
    list: async () => ({ objects: [...m.keys()].map((key) => ({ key, size: 1 })), truncated: false }),
    _keys: () => [...m.keys()],
  } as unknown as R2Bucket & { _keys(): string[] };
}

test("Line儲存櫃整批操作：改誰看得到、刪除；只有管理的人、只動自己櫃裡的檔案、創辦人的櫃不能改權限", async () => {
  const bucket = memR2();
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on", MEDIA: bucket };
  const db = env.DB;
  const call = async <T = Record<string, unknown>,>(method: string, path: string, opts: { token?: string; body?: unknown } = {}) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", { body: { sub } })).data.token;
  const [desk, silver] = await Promise.all([login("demo-desk"), login("demo-silver")]);
  await db.prepare("INSERT INTO lockers (owner_sub, owner_name, visibility) VALUES ('demo-desk', '櫃檯', 'public')").run();
  await db.prepare("INSERT INTO lockers (owner_sub, owner_name, visibility) VALUES ('demo-silver', '銀章', 'public')").run();
  for (const id of ["a1", "a2", "a3"]) {
    await bucket.put(`locker/demo-desk/${id}.jpg`, new Uint8Array([1, 2, 3]) as never);
    await db.prepare("INSERT INTO locker_items (id, owner_sub, kind, name, r2_key, mime, bytes, source) VALUES (?, 'demo-desk', 'image', ?, ?, 'image/jpeg', 3, 'upload')").bind(id, `${id}.jpg`, `locker/demo-desk/${id}.jpg`).run();
  }
  // 別人櫃裡的檔案：整批操作送它的編號也不會被動到。
  await bucket.put("locker/demo-silver/s1.jpg", new Uint8Array([9]) as never);
  await db.prepare("INSERT INTO locker_items (id, owner_sub, kind, name, r2_key, mime, bytes, source, level) VALUES ('s1', 'demo-silver', 'image', 's1.jpg', 'locker/demo-silver/s1.jpg', 'image/jpeg', 1, 'upload', 'team')").run();
  const levelOf = async (id: string) => (await db.prepare("SELECT level FROM locker_items WHERE id = ?").bind(id).first<{ level: string }>())?.level ?? null;

  // 整批改誰看得到
  assert.equal((await call("POST", "/locker/items/level", { body: { owner: "demo-desk", ids: ["a1"], level: "private" } })).status, 401, "沒登入不行");
  assert.equal((await call("POST", "/locker/items/level", { token: silver, body: { owner: "demo-desk", ids: ["a1"], level: "private" } })).status, 403, "不是管理的人不行");
  assert.equal((await call("POST", "/locker/items/level", { token: desk, body: { owner: "demo-desk", ids: [], level: "private" } })).status, 400, "沒選檔案");
  assert.equal((await call("POST", "/locker/items/level", { token: desk, body: { owner: "demo-desk", ids: ["a1"], level: "everyone" } })).status, 400, "權限送錯不套用預設值");
  assert.equal((await call("POST", "/locker/items/level", { token: desk, body: { owner: "demo-desk", ids: Array.from({ length: 201 }, (_, i) => `x${i}`), level: "private" } })).status, 400, "一次最多 200 個");
  assert.equal(await levelOf("a1"), "team", "擋下來的都沒有改到");
  const lv = await call<{ ok: boolean; changed: number }>("POST", "/locker/items/level", { token: desk, body: { owner: "demo-desk", ids: ["a1", "a2", "s1", "a1"], level: "private" } });
  assert.equal(lv.status, 200, JSON.stringify(lv.data));
  assert.equal(lv.data.changed, 2);
  assert.deepEqual([await levelOf("a1"), await levelOf("a2"), await levelOf("a3"), await levelOf("s1")], ["private", "private", "team", "team"], "只改選到的、而且只改自己櫃裡的");

  // 創辦人的儲存櫃固定權限：整批也不能改
  await db.prepare("INSERT INTO ui_settings (key, value) VALUES ('founders', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(["demo-desk"])).run();
  clearFounderMemo();
  assert.equal((await call("POST", "/locker/items/level", { token: desk, body: { owner: "demo-desk", ids: ["a3"], level: "public" } })).status, 403, "創辦人的櫃不能改權限");
  assert.equal(await levelOf("a3"), "team");
  await db.prepare("DELETE FROM ui_settings WHERE key = 'founders'").run();
  clearFounderMemo();

  // 整批刪除
  assert.equal((await call("POST", "/locker/items/delete", { token: silver, body: { owner: "demo-desk", ids: ["a1"] } })).status, 403, "不是管理的人不能刪");
  assert.equal((await call("POST", "/locker/items/delete", { token: desk, body: { owner: "demo-desk", ids: [] } })).status, 400);
  const del = await call<{ ok: boolean; deleted: number }>("POST", "/locker/items/delete", { token: desk, body: { owner: "demo-desk", ids: ["a1", "a2", "s1", "nope"] } });
  assert.equal(del.status, 200, JSON.stringify(del.data));
  assert.equal(del.data.deleted, 2);
  assert.deepEqual([await levelOf("a1"), await levelOf("a2"), await levelOf("a3"), await levelOf("s1")], [null, null, "team", "team"], "只刪選到的、別人櫃裡的不動");
  // 共用回收桶（杜杜龍 2026-12-20）：刪除＝進回收桶，30 天內救得回來，檔案本體先留著。
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM file_trash WHERE owner_sub = 'demo-desk'").first<{ n: number }>())!.n, 2, "進回收桶");
  assert.equal(bucket._keys().length, 4, "檔案本體還在（永久刪除才刪）");
});
