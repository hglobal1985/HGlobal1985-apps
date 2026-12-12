import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { CourseDetail } from "../src/contract.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 杜杜龍 2026-12-12 回報「無法移動教材的區塊」：課程有 215 個教材時，一道指令帶超過 100 個參數，資料庫拒絕。
// 這裡另外檢查每一道指令的參數都不超過 100 個（正式資料庫的上限）。
test("教材超過 100 個也能調整順序，且每道指令參數不超過 100 個", async () => {
  const db = createTestDb();
  const prep = db.prepare.bind(db);
  let maxParams = 0;
  db.prepare = ((sql: string) => {
    const st = prep(sql);
    const bind = st.bind.bind(st);
    st.bind = ((...a: unknown[]) => ((maxParams = Math.max(maxParams, a.length)), bind(...a))) as typeof st.bind;
    return st;
  }) as typeof db.prepare;
  const env: Env = { DB: db, DEMO_LOGIN: "on" };
  const call = async <T = Record<string, unknown>,>(method: string, path: string, opts: { token?: string; body?: unknown } = {}) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const admin = (await call<{ token: string }>("POST", "/auth/demo", { body: { sub: "demo-admin" } })).data.token;
  const list = (await call<CourseDetail>("POST", "/admin/courses", { token: admin, body: { title: "大清單", isList: true, status: "published" } })).data;
  for (let i = 0; i < 120; i++) await call("POST", `/admin/courses/${list.id}/lessons?lite=1`, { token: admin, body: { kind: "section", title: `區塊${i}` } });
  const d = (await call<CourseDetail>("GET", `/courses/${list.id}`, { token: admin })).data;
  const ids = d.lessons.filter((l) => !l.full).map((l) => l.id);
  assert.equal(ids.length, 120);
  maxParams = 0;
  const rev = [...ids].reverse();
  assert.equal((await call("POST", `/admin/courses/${list.id}/lessons/order?lite=1`, { token: admin, body: { ids: rev } })).status, 200);
  assert.ok(maxParams <= 100, `最多 ${maxParams} 個參數`);
  const after = (await call<CourseDetail>("GET", `/courses/${list.id}`, { token: admin })).data;
  assert.deepEqual(after.lessons.filter((l) => !l.full).map((l) => l.id), rev);
});
