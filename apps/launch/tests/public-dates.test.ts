import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { CourseDetail, Playback } from "../src/contract.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

function setup() {
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on" };
  const call = async <T = Record<string, unknown>,>(method: string, path: string, opts: { token?: string; body?: unknown } = {}) => {
    const res = await handleApi(
      new Request(`https://learn.test/api/v2${path}`, {
        method,
        headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      }),
      env,
    );
    return { status: res.status, data: (await res.json()) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", { body: { sub } })).data.token;
  return { call, login };
}

test("完全公開：訪客可看免費且已上架的公開課程與章節；其他一律要求登入；付費課程不能公開", async () => {
  const { call, login } = setup();
  const admin = await login("demo-admin");
  const made = await call<CourseDetail>("POST", "/admin/courses", { token: admin, body: { title: "公開講座", priceTwd: 0, status: "published", isPublic: true } });
  assert.equal(made.status, 200);
  assert.equal(made.data.isPublic, true);
  const id = made.data.id;
  const lessonId = made.data.lessons[0]!.id;

  // 課程類即使免費、完全公開，也必須先登入並按報名才能收看（杜杜龍 2026-11-22）：訪客能看介紹，章節鎖住、不能播放
  const guest = await call<CourseDetail>("GET", `/courses/${id}`);
  assert.equal(guest.status, 200);
  assert.equal(guest.data.lessons[0]!.locked, true);
  assert.equal(guest.data.enrollment, null);
  assert.notEqual((await call<Playback>("GET", `/courses/${id}/lessons/${lessonId}/playback`)).status, 200);

  // 已登入但還沒報名的會員：一樣鎖住；按下免費報名後才能看、記錄進度
  const student = await login("demo-student");
  const asMember = await call<CourseDetail>("GET", `/courses/${id}`, { token: student });
  assert.equal(asMember.data.lessons[0]!.locked, true);
  assert.equal((await call("GET", `/courses/${id}/lessons/${lessonId}/playback`, { token: student })).status, 403);
  assert.equal((await call("POST", "/orders", { token: student, body: { courseIds: [id] } })).status, 200);
  assert.equal((await call<CourseDetail>("GET", `/courses/${id}`, { token: student })).data.lessons[0]!.locked, false);
  assert.equal((await call("GET", `/courses/${id}/lessons/${lessonId}/playback`, { token: student })).status, 404); // 報名後有權限；這堂沒有影片（示範影片已永久移除，杜杜龍 2026-12-11）
  assert.equal((await call("POST", `/courses/${id}/lessons/${lessonId}/complete`, { token: student })).status, 200);
  // 清單／教材類（沒有報名）完全公開：訪客不用報名就能進
  const list = await call<CourseDetail>("POST", "/admin/courses", { token: admin, body: { title: "公開清單", isList: true, status: "published" } });
  assert.equal(list.status, 200);
  assert.equal((await call<CourseDetail>("GET", `/courses/${list.data.id}`)).status, 200);
  // 沒有公開的課程：訪客一律 401
  assert.equal((await call("GET", "/courses/share")).status, 401);
  assert.equal((await call("GET", "/courses/share/lessons/share-welcome/playback")).status, 401);
  // 公開但未上架：訪客看不到
  await call("PATCH", `/admin/courses/${id}`, { token: admin, body: { status: "draft" } });
  assert.equal((await call("GET", `/courses/${id}`)).status, 401);
  await call("PATCH", `/admin/courses/${id}`, { token: admin, body: { status: "published" } });
  // 付費課程不能設為公開，公開課程也不能改成付費
  assert.equal((await call("POST", "/admin/courses", { token: admin, body: { title: "付費公開", priceTwd: 100, isPublic: true } })).status, 400);
  // 公開課程改成付費：不再被擋，但自動不再免登入可看（誰可以瀏覽仍是「所有人」，介紹可看、內容鎖住）。
  const paid = await call<CourseDetail>("PATCH", `/admin/courses/${id}`, { token: admin, body: { priceTwd: 100 } });
  assert.equal(paid.status, 200);
  assert.equal(paid.data.isPublic, false);
  assert.equal(paid.data.viewScope, "all");
  assert.equal((await call("GET", `/courses/${id}`)).status, 200);
  assert.equal((await call("GET", `/courses/${id}/lessons/${lessonId}/playback`)).status, 401);
  await call("PATCH", `/admin/courses/${id}`, { token: admin, body: { priceTwd: 0 } });
  // 關閉公開後訪客又看不到
  await call("PATCH", `/admin/courses/${id}`, { token: admin, body: { isPublic: false } });
  assert.equal((await call("GET", `/courses/${id}`)).status, 401);
});

test("活動日期：課程與每一則章節都可設定、清除，格式錯誤會被擋", async () => {
  const { call, login } = setup();
  const admin = await login("demo-admin");
  const made = await call<CourseDetail>("POST", "/admin/courses", { token: admin, body: { title: "有日期", eventStart: "2026-12-05" } });
  assert.equal(made.data.eventStart, "2026-12-05");
  const added = await call<CourseDetail>("POST", `/admin/courses/${made.data.id}/lessons`, { token: admin, body: { title: "第二堂", eventDate: "2026-12-06" } });
  assert.deepEqual(added.data.lessons.map((l) => l.eventDate), ["2026-12-05", "2026-12-06"], "第 1 堂沿用課程開始日");
  const lid = added.data.lessons[0]!.id;
  const first = async () => (await call<CourseDetail>("GET", `/courses/${made.data.id}`, { token: admin })).data.lessons[0]!.eventDate;
  assert.equal((await call("PATCH", `/admin/lessons/${lid}`, { token: admin, body: { eventDate: "2026-12-05" } })).status, 200);
  assert.equal(await first(), "2026-12-05");
  assert.equal((await call("PATCH", `/admin/lessons/${lid}`, { token: admin, body: { eventDate: "12/05" } })).status, 400);
  assert.equal((await call("PATCH", `/admin/lessons/${lid}`, { token: admin, body: { eventDate: null } })).status, 200);
  assert.equal(await first(), "2026-12-05", "清除＝改回跟著課程日期");
});
