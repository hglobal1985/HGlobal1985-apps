import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { CourseDetail } from "../src/contract.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

test("教材「開新視窗下載」：沒設定過時影片以外的連結視為勾選、可明確取消／勾選", async () => {
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on" };
  const call = async <T = Record<string, unknown>,>(method: string, path: string, opts: { token?: string; body?: unknown } = {}) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const admin = (await call<{ token: string }>("POST", "/auth/demo", { body: { sub: "demo-admin" } })).data.token;
  const c = (await call<CourseDetail>("POST", "/admin/courses", { token: admin, body: { title: "素材", isList: true, status: "published" } })).data;
  const d = (await call<CourseDetail>("POST", `/admin/courses/${c.id}/materials`, { token: admin, body: { url: "https://docs.google.com/presentation/d/abc/edit", title: "簡報" } })).data;
  const id = d.lessons.find((l) => l.title === "簡報")!.id;
  const get = async () => (await call<CourseDetail>("GET", `/courses/${c.id}`, { token: admin })).data.lessons.find((l) => l.id === id)!;
  assert.equal((await get()).openNew, true);
  assert.equal((await call("PATCH", `/admin/lessons/${id}`, { token: admin, body: { openNew: false } })).status, 200);
  assert.equal((await get()).openNew, false);
  assert.equal((await call("PATCH", `/admin/lessons/${id}`, { token: admin, body: { openNew: true } })).status, 200);
  assert.equal((await get()).openNew, true);
});
