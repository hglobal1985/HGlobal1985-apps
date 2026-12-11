import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { CourseDetail } from "../src/contract.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

test("刪除區塊連同裡面的教材；區塊名稱可以空白（杜杜龍 2026-12-11）", async () => {
  const db = createTestDb();
  const env: Env = { DB: db, DEMO_LOGIN: "on" };
  const call = async <T = Record<string, unknown>,>(method: string, path: string, opts: { token?: string; body?: unknown } = {}) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const admin = (await call<{ token: string }>("POST", "/auth/demo", { body: { sub: "demo-admin" } })).data.token;
  const c = (await call<CourseDetail>("POST", "/admin/courses", { token: admin, body: { isList: true, title: "旅遊特攻營", series: "旅遊特攻營" } })).data;
  const add = (body: unknown) => call<CourseDetail>("POST", `/admin/courses/${c.id}/lessons`, { token: admin, body });
  await add({ kind: "section", title: "音檔" });
  await add({ kind: "material", title: "總結" });
  await add({ kind: "section", title: "簡報" });
  await add({ kind: "material", title: "簡報一" });
  await add({ kind: "material", title: "簡報二" });
  const d = (await call<CourseDetail>("GET", `/courses/${c.id}`, { token: admin })).data;
  const ppt = d.lessons.find((l) => l.section && l.title === "簡報")!;
  const del = await call<{ deleted: number }>("DELETE", `/admin/lessons/${ppt.id}`, { token: admin });
  assert.equal(del.status, 200);
  assert.equal(del.data.deleted, 3, "區塊＋兩份教材");
  const after = (await call<CourseDetail>("GET", `/courses/${c.id}`, { token: admin })).data;
  assert.deepEqual(after.lessons.map((l) => l.title), ["音檔", "總結"], "簡報沒有併到上一個區塊");
  // 區塊名稱可以空白
  const audio = after.lessons.find((l) => l.section)!;
  assert.equal((await call("PATCH", `/admin/lessons/${audio.id}`, { token: admin, body: { title: "" } })).status, 200);
  assert.equal((await add({ kind: "section", title: "" })).status, 200);
  assert.equal((await add({ kind: "material", title: "" })).status, 400, "教材名稱仍必填");
  const last = (await call<CourseDetail>("GET", `/courses/${c.id}`, { token: admin })).data;
  assert.equal(last.lessons.filter((l) => l.section && l.title === "").length, 2);
});
