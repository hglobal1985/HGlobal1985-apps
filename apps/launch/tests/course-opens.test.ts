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

// 杜杜龍 2026-12-10：播放過的純教材也列進「學習中」（取代 2026-11-16「純教材不列入學習中」）。
test("學習中：純教材播放過就算開始學習（只打開不算）", async () => {
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on" };
  const call = async <T = unknown>(method: string, path: string, token?: string, body?: unknown) => {
    const res = await handleApi(
      new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }),
      env,
    );
    return { status: res.status, data: (await res.json()) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", undefined, { sub })).data.token;
  const [admin, student] = [await login("demo-admin"), await login("demo-student")];
  const id = (await call<CourseDetail>("POST", "/admin/courses", admin, { title: "新品清單", isList: true })).data.id;
  const video = (await call<CourseDetail>("POST", `/admin/courses/${id}/materials`, admin, { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", title: "新品影片" })).data.lessons.find((l) => l.title === "新品影片")!;
  await call("PATCH", `/admin/courses/${id}`, admin, { status: "published" });
  const mine = async () => (await call<CourseSummary[]>("GET", "/courses", student)).data.find((c) => c.id === id)!;

  assert.equal((await mine()).isList, true);
  await call("POST", "/course-views", student, { courseId: id });
  assert.equal((await mine()).started, false, "只打開課程頁不算開始學習");
  assert.equal((await call("POST", `/courses/${id}/lessons/${video.id}/watch`, student, { ratio: 0.3 })).status, 200);
  const after = await mine();
  assert.equal(after.started, true, "播放過：列進學習中");
  assert.match(after.lastLearnedAt ?? "", /^\d{4}-\d{2}-\d{2}T/);
});

// 杜杜龍 2026-12-10：「我」頁上台與課程頁「我的上台」兩邊同步——算哪些教材、列哪些課用同一份判斷。
test("上台：「我」頁上台與課程頁「我的上台」列出同樣的課", async () => {
  const db = createTestDb();
  const env: Env = { DB: db, DEMO_LOGIN: "on" };
  const call = async <T = unknown>(method: string, path: string, token?: string) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: token ? { authorization: `Bearer ${token}` } : {} }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const student = ((await (await handleApi(new Request("https://learn.test/api/v2/auth/demo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sub: "demo-student" }) }), env)).json()) as { token: string }).token;
  await db.prepare("INSERT INTO courses (id, title, status, view_scope) VALUES ('st1', '有上台章節', 'published', 'all'), ('st2', '只有試看片段', 'published', 'all'), ('st3', '私密連結課', 'published', 'link_login'), ('st4', '上台教材', 'published', 'all')").run();
  await db
    .prepare("INSERT INTO lessons (id, course_id, position, title, kind, media_type, sharer) VALUES ('sl1', 'st1', 0, '第一堂', 'chapter', 'youtube', '上台甲'), ('sl2', 'st2', 0, '試看', 'material', 'demo', '上台甲'), ('sl3', 'st3', 0, '私密', 'chapter', 'youtube', '上台甲'), ('sl4', 'st4', 0, '主持', 'material', 'youtube', '上台 甲'), ('sl5', 'st1', 1, '第二堂', 'chapter', 'youtube', '上台甲'), ('sl6', 'st1', 2, '別人的', 'chapter', 'youtube', '別人')")
    .run();
  await db.prepare("INSERT INTO sharer_links (name_key, sharer_name, member_sub, member_name) VALUES ('上台甲', '上台甲', 'demo-student', '學員')").run();
  const zone = (await call<{ courses: { id: string; shareLesson: string | null; shareLessons: string[] }[] }>("GET", "/my/success-path", student)).data.courses;
  const me = (await call<{ sharer: { lessons: { id: string; courseId: string }[]; courses: number } | null }>("GET", "/people?sub=demo-student", student)).data.sharer!;
  assert.deepEqual(zone.map((c) => c.id).sort(), ["st1", "st4"], "我的上台：試看片段與私密連結的課不列");
  assert.deepEqual([...new Set(me.lessons.map((l) => l.courseId))].sort(), ["st1", "st4"], "「我」頁上台：同樣兩門課");
  assert.equal(me.courses, zone.length, "宮格數字（幾門）和我的上台一樣");
  assert.equal(zone.find((c) => c.id === "st4")!.shareLesson, "sl4");
  // 一門課上台兩堂以上：回傳每一堂（課程頁點卡片彈上拉選單列出這幾堂，杜杜龍 2026-12-10）；別人上台的不列。
  assert.deepEqual(zone.find((c) => c.id === "st1")!.shareLessons, ["sl1", "sl5"]);
  assert.deepEqual(zone.find((c) => c.id === "st4")!.shareLessons, ["sl4"]);
  assert.deepEqual(me.lessons.filter((l) => l.courseId === "st1").map((l) => l.id).sort(), ["sl1", "sl5"], "「我」頁上台同樣兩堂");
});
