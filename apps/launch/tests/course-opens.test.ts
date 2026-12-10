import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { CourseDetail, CourseSummary } from "../src/contract.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 杜杜龍 2026-12-10：「學習中的教材排序要依照我最近一次開啟他的時間排序」——打開課程頁也算進最近一次學習時間。
test("學習中排序：打開課程頁會更新最近一次學習時間（訪客打開不記）", async () => {
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on" };
  const call = async <T = unknown>(method: string, path: string, token?: string, body?: unknown) => {
    const res = await handleApi(
      new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }),
      env,
    );
    return { status: res.status, data: (await res.json()) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", undefined, { sub })).data.token;
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const admin = await login("demo-admin");
  const student = await login("demo-student");
  const make = async (title: string) => {
    const c = (await call<CourseDetail>("POST", "/admin/courses", admin, { title, priceTwd: 0, isPublic: true })).data;
    await call("PATCH", `/admin/courses/${c.id}`, admin, { status: "published" });
    await call("POST", "/orders", student, { courseIds: [c.id] });
    return { id: c.id, lessonId: (await call<CourseDetail>("GET", `/courses/${c.id}`, admin)).data.lessons[0]!.id };
  };
  const a = await make("課程甲");
  const b = await make("課程乙");
  const order = async () =>
    (await call<CourseSummary[]>("GET", "/courses", student)).data
      .filter((c) => c.id === a.id || c.id === b.id)
      .sort((x, y) => (y.lastLearnedAt ?? "").localeCompare(x.lastLearnedAt ?? ""))
      .map((c) => c.id);

  await call("POST", `/courses/${a.id}/lessons/${a.lessonId}/watch`, student, { ratio: 0.3 });
  await wait(5);
  await call("POST", `/courses/${b.id}/lessons/${b.lessonId}/watch`, student, { ratio: 0.3 });
  assert.deepEqual(await order(), [b.id, a.id], "乙比較晚播放：乙在前");

  await wait(5);
  assert.equal((await call<{ ok: boolean }>("POST", "/course-views", undefined, { courseId: a.id })).data.ok, true);
  assert.deepEqual(await order(), [b.id, a.id], "訪客打開不算這位會員的開啟");

  assert.equal((await call<{ ok: boolean }>("POST", "/course-views", student, { courseId: a.id })).data.ok, true);
  assert.deepEqual(await order(), [a.id, b.id], "只是打開甲的課程頁，甲就排到最前面");

  await wait(5);
  await call("POST", "/course-views", student, { courseId: b.id });
  await wait(5);
  await call("POST", "/course-views", student, { courseId: b.id }); // 同一門課再打開：更新時間，不會重複一筆
  assert.deepEqual(await order(), [b.id, a.id]);
  const rows = await env.DB.prepare("SELECT COUNT(*) AS n FROM course_opens WHERE member_sub = 'demo-student'").first<{ n: number }>();
  assert.equal(rows?.n, 2);
});
