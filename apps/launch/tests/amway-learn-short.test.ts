import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { CourseDetail } from "../src/contract.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

test("安麗行動大學的連結一律是短片、不能取消（杜杜龍 2026-12-11）", async () => {
  const db = createTestDb();
  const env: Env = { DB: db, DEMO_LOGIN: "on" };
  const call = async <T = Record<string, unknown>,>(method: string, path: string, opts: { token?: string; body?: unknown } = {}) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const admin = (await call<{ token: string }>("POST", "/auth/demo", { body: { sub: "demo-admin" } })).data.token;
  const c = (await call<CourseDetail>("POST", "/admin/courses", { token: admin, body: { isList: true, title: "R&J 100", series: "R&J 100" } })).data;
  await call("POST", `/admin/courses/${c.id}/materials`, { token: admin, body: { url: "https://tw.click.amway.com/OMGn1t3P", title: "天生冒險家" } });
  await call("POST", `/admin/courses/${c.id}/materials`, { token: admin, body: { url: "https://example.com/a", title: "一般網頁" } });
  const d = (await call<CourseDetail>("GET", `/courses/${c.id}`, { token: admin })).data;
  const amway = d.lessons.find((l) => l.title === "天生冒險家")!;
  assert.equal(amway.linkType, "amway_learn");
  assert.equal(amway.isShort, true);
  assert.equal(amway.shortForced, "amway_learn");
  const web = d.lessons.find((l) => l.title === "一般網頁")!;
  assert.equal(web.isShort, undefined, "一般網頁沒有短片");
});
