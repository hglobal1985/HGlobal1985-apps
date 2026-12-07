import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { createTestDb } from "./sqlite-d1.ts";

test("勾「無」：主講人、獎銜、職稱清空，不再用名稱產生網址", async () => {
  const db = createTestDb();
  const env = { DB: db, DEMO_LOGIN: "on" } as never;
  const call = async (method: string, path: string, token: string, body?: unknown) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: res.status, data: (await res.json()) as Record<string, unknown> };
  };
  const token = (await (await handleApi(new Request("https://learn.test/api/v2/auth/demo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sub: "demo-admin" }) }), env)).json() as { token: string }).token;
  const urlOf = async (id: string) => (await db.prepare("SELECT url_name, teacher, teacher_rank, teacher_title, no_speaker FROM courses WHERE id = ?").bind(id).first<Record<string, unknown>>())!;

  const a = await call("POST", "/admin/courses", token, { title: "脂肪對身體的影響", noSpeaker: true, teacher: "王大明", teacherTitle: "講師", teacherRank: "gold" });
  assert.equal(a.status, 200);
  const rowA = await urlOf(a.data.id as string);
  assert.deepEqual([rowA.teacher, rowA.teacher_rank, rowA.teacher_title, rowA.no_speaker], ["", "", "", 1]);
  assert.equal(rowA.url_name, null);
  assert.equal(a.data.noSpeaker, true);

  const c = await call("PATCH", `/admin/courses/${a.data.id}`, token, { noSpeaker: false, teacher: "王大明" });
  assert.equal(c.status, 200);
  assert.equal((await urlOf(a.data.id as string)).url_name, null);
});
