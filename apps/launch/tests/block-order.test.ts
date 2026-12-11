import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

test("編輯面板區塊順序：公開讀取、只有超級管理員能改、去重與清理", async () => {
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on" };
  const call = async <T,>(method: string, path: string, token?: string, body?: unknown) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", undefined, { sub })).data.token;
  const admin = await login("demo-admin");
  const president = await login("demo-president");
  assert.deepEqual((await call("GET", "/block-order")).data, { order: [] });
  assert.equal((await call("PUT", "/admin/block-order", president, { order: ["課表管理"] })).status, 403);
  assert.equal((await call("PUT", "/admin/block-order", admin, { order: [" 課表管理 ", "基本資料", "課表管理", 3, ""] })).status, 200);
  assert.deepEqual((await call("GET", "/block-order")).data, { order: ["課表管理", "基本資料"] });
});
