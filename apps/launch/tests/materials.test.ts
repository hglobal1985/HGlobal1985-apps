import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { CourseDetail } from "../src/contract.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

function setup() {
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on" };
  const call = async <T,>(method: string, path: string, token?: string, body?: unknown) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  return { call };
}

test("教材：連續編號、整份一起排序、複製一堂（章節與教材已統一，杜杜龍 2026-12-11）", async () => {
  const { call } = setup();
  const token = (await call<{ token: string }>("POST", "/auth/demo", undefined, { sub: "demo-admin" })).data.token;
  const made = await call<CourseDetail>("POST", "/admin/courses", token, { title: "教材測試", hostUnit: "寰宇總部" });
  const id = made.data.id;
  // 建立時已有第 1 堂；再加 3 份（不帶 kind、舊版 App 傳 chapter、傳 material 都一律是教材）
  await call("POST", `/admin/courses/${id}/lessons`, token, { title: "第二堂" });
  await call("POST", `/admin/courses/${id}/lessons`, token, { title: "講義 A", kind: "chapter" });
  const d = await call<CourseDetail>("POST", `/admin/courses/${id}/lessons`, token, { title: "講義 B", kind: "material" });
  assert.equal(d.status, 200);
  assert.ok(d.data.lessons.every((l) => l.material), "單元一律是教材");
  assert.deepEqual(d.data.lessons.map((l) => [l.title, l.position]), [["第 1 堂", 1], ["第二堂", 2], ["講義 A", 3], ["講義 B", 4]], "同一組連續編號");
  assert.equal(d.data.lessonCount, 0, "沒有影音、沒有長度的教材不計入堂數");
  const ids = d.data.lessons.map((l) => l.id);
  // 整份一起排序
  const re = await call<CourseDetail>("POST", `/admin/courses/${id}/lessons/order`, token, { ids: [ids[3], ids[0], ids[1], ids[2]] });
  assert.deepEqual(re.data.lessons.map((l) => l.title), ["講義 B", "第 1 堂", "第二堂", "講義 A"]);
  // 只送一部分會被擋
  const bad = await call("POST", `/admin/courses/${id}/lessons/order`, token, { ids: [ids[0], ids[2]] });
  assert.equal(bad.status, 400);
  // 複製：放在原本那份後面
  const cp = await call<CourseDetail>("POST", `/admin/lessons/${ids[0]}/duplicate`, token);
  assert.equal(cp.status, 200);
  assert.deepEqual(cp.data.lessons.map((l) => l.title), ["講義 B", "第 1 堂", "第 1 堂（複製）", "第二堂", "講義 A"]);
});
