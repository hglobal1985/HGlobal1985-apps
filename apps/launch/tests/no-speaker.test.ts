import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { createTestDb } from "./sqlite-d1.ts";

test("課程卡的主講人、獎銜、職稱、無主講人欄位已刪除（杜杜龍 2026-12-07）：資料表沒有這些欄位，舊 App 送來也忽略", async () => {
  const db = createTestDb();
  const env = { DB: db, DEMO_LOGIN: "on" } as never;
  const call = async (method: string, path: string, token: string, body?: unknown) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: res.status, data: (await res.json()) as Record<string, unknown> };
  };
  const token = (await (await handleApi(new Request("https://learn.test/api/v2/auth/demo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sub: "demo-admin" }) }), env)).json() as { token: string }).token;
  const cols = (await db.prepare("SELECT name FROM pragma_table_info('courses')").all<{ name: string }>()).results.map((r) => r.name);
  for (const c of ["teacher", "teacher_rank", "teacher_title", "no_speaker"]) assert.ok(!cols.includes(c), `courses 不應該再有 ${c}`);

  const a = await call("POST", "/admin/courses", token, { title: "脂肪對身體的影響", noSpeaker: true, teacher: "王大明", teacherTitle: "講師", teacherRank: "Gold_Producer" });
  assert.equal(a.status, 200);
  assert.equal(a.data.speaker, "");
  for (const k of ["teacher", "teacherRank", "teacherTitle", "noSpeaker"]) assert.equal(k in a.data, false);
  const c = await call("PATCH", `/admin/courses/${a.data.id}`, token, { teacher: "王大明", title: "脂肪對身體的影響（新）" });
  assert.equal(c.status, 200);
  assert.equal(c.data.speaker, "");
});
