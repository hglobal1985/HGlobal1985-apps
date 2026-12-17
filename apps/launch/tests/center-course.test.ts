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
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", undefined, { sub })).data.token;
  return { call, login, env };
}

test("中心課程由主辦單位自動決定（不再手動勾選）：只有總部＝一般課程，含中心＝中心課程；中心音控建立的一定是中心課程", async () => {
  const { call, login } = setup();
  const admin = await login("demo-admin");
  const a = await call<CourseDetail>("POST", "/admin/courses", admin, { title: "總部課", hostUnit: "寰宇總部" });
  assert.equal(a.data.centerCourse, false);
  await call("PATCH", `/admin/courses/${a.data.id}`, admin, { centerCourse: true });
  assert.equal((await call<CourseDetail>("GET", `/courses/${a.data.id}`, admin)).data.centerCourse, false, "手動設定不再有效");
  await call("PATCH", `/admin/courses/${a.data.id}`, admin, { hostUnit: "南京 062" });
  assert.equal((await call<CourseDetail>("GET", `/courses/${a.data.id}`, admin)).data.centerCourse, true, "主辦單位改成中心＝中心課程");
  await call("PATCH", `/admin/courses/${a.data.id}`, admin, { hostUnit: "寰宇總部" });
  assert.equal((await call<CourseDetail>("GET", `/courses/${a.data.id}`, admin)).data.centerCourse, false);

  const president = await login("demo-president");
  const b = await call<CourseDetail>("POST", "/admin/courses", president, { title: "中心課" });
  assert.equal(b.data.centerCourse, true);
});

test("課程網址（不用羅馬拼音）：有主辦中心＝中心縮寫/數字（每個中心各自從 1 起）；沒有中心也沒有系列＝沒有網址（用 /course/流水號）；換中心重新編號、舊網址是別名", async () => {
  const { call, login } = setup();
  const admin = await login("demo-admin");
  const mk = async (title: string, hostUnit = "南京 062") => (await call<CourseDetail>("POST", "/admin/courses", admin, { title, teacher: "王小明", hostUnit })).data;
  const c0 = await mk("早先建立");
  assert.equal(c0.pagePath, null, "中心還沒設縮寫＝沒有專屬網址");
  assert.equal((await call("PUT", "/admin/short-links", admin, { kind: "center", value: "南京 062", slug: "NJ" })).status, 200);
  const c1 = await mk("第一場");
  const c2 = await mk("第二場");
  const hq = await mk("總部課", "寰宇總部");
  assert.equal(c1.pagePath, "NJ/2", "同中心依序編號（早先建立的補成 1）");
  assert.equal(c2.pagePath, "NJ/3");
  assert.equal((await call<CourseDetail>("GET", `/courses/${c0.id}`, admin)).data.pagePath, "NJ/1", "設定縮寫後自動補上");
  assert.equal(hq.pagePath, null, "沒有主辦中心＝沒有 hq 網址");
  assert.ok(typeof hq.no === "number" && hq.no >= 1, "有流水號給 /course/編號用");
  assert.equal((await call<{ courseId: string }>("GET", `/course-no/${hq.no}`)).data.courseId, hq.id);
  for (const path of ["NJ/2", "nj/2"]) assert.equal((await call<{ courseId: string }>("GET", `/short-links/${path}`)).data.courseId, c1.id, path);
  assert.equal((await call("GET", "/short-links/nj/99")).status, 404);
  assert.equal(c1.shortPath, "NJ", "短網址一層＝中心縮寫");
  await call("PATCH", `/admin/courses/${c2.id}`, admin, { hostUnit: "台北 001" });
  assert.equal((await call<CourseDetail>("GET", `/courses/${c2.id}`, admin)).data.pagePath, null, "換到沒有縮寫的中心＝沒有網址");
  assert.equal((await call<{ courseId: string }>("GET", "/short-links/nj/3")).data.courseId, c2.id, "舊網址仍然有效");
  // 杜杜龍 2026-12-17：有主辦中心的課，就算掛了有短網址的系列，也一律用中心網址；舊的系列網址照常打得開；沒有中心的課維持系列網址
  assert.equal((await call("PUT", "/admin/short-links", admin, { kind: "series", value: "未分類", slug: "other" })).status, 200);
  await call("PATCH", `/admin/courses/${c1.id}`, admin, { series: "未分類" });
  await call("PATCH", `/admin/courses/${hq.id}`, admin, { series: "未分類" });
  const c1s = (await call<CourseDetail>("GET", `/courses/${c1.id}`, admin)).data;
  assert.equal(c1s.pagePath, "NJ/2", "掛了系列仍用中心網址");
  assert.equal(c1s.invitePath ?? null, null, "邀請也用中心網址");
  assert.ok(c1s.matUrl, "系列編號照樣有（舊網址用）");
  assert.equal((await call<{ courseId: string }>("GET", `/short-links/other/${c1s.matUrl}`, admin)).data.courseId, c1.id, "舊的系列網址照常打得開");
  assert.equal((await call<{ courseId: string }>("GET", "/short-links/NJ/2", admin)).data.courseId, c1.id);
  const hqs = (await call<CourseDetail>("GET", `/courses/${hq.id}`, admin)).data;
  assert.equal(hqs.pagePath, `other/${hqs.matUrl}`, "沒有主辦中心＝維持系列網址");
});

test("有上傳教材（hasMaterial）：任何一堂設了影音來源或有附件才算；沒有的不算（中心清單排序只計算這樣的課程）", async () => {
  const { call, login } = setup();
  const admin = await login("demo-admin");
  const mk = async (title: string) => (await call<CourseDetail>("POST", "/admin/courses", admin, { title, teacher: "王小明", hostUnit: "南京 062", status: "published" })).data;
  const has = async (id: string) => (await call<CourseDetail>("GET", `/courses/${id}`, admin)).data.hasMaterial;
  const empty = await mk("沒教材");
  const video = await mk("有影片");
  const file = await mk("有教材連結");
  assert.deepEqual([await has(empty.id), await has(video.id), await has(file.id)], [false, false, false], "新課程只有空的示範章節");
  await call("PATCH", `/admin/lessons/${video.lessons[0]!.id}`, admin, { mediaType: "youtube", mediaRef: "dQw4w9WgXcQ" });
  assert.equal(await has(video.id), true, "章節設了 YouTube");
  const added = await call("POST", `/admin/courses/${file.id}/materials`, admin, { url: "https://www.canva.com/design/x", title: "簡報" });
  assert.equal(added.status, 200);
  assert.equal(await has(file.id), true, "有「其他教材」連結");
  assert.equal(await has(empty.id), false);
});

test("短片專輯：勾選存得住；單元索引納入短片專輯的影音教材、不含非影音", async () => {
  const { call, login } = setup();
  const admin = await login("demo-admin");
  const c = (await call<CourseDetail>("POST", "/admin/courses", admin, { title: "短片課", hostUnit: "寰宇總部", status: "published", isShorts: true })).data;
  assert.equal(c.isShorts, true);
  await call("PATCH", `/admin/courses/${c.id}`, admin, { status: "published" });
  const withMedia = (await call<CourseDetail>("POST", `/admin/courses/${c.id}/lessons`, admin, { title: "影音教材", kind: "material" })).data.lessons.find((l) => l.title === "影音教材")!.id;
  await call("PATCH", `/admin/lessons/${withMedia}`, admin, { mediaType: "youtube", mediaRef: "dQw4w9WgXcQ" });
  await call("POST", `/admin/courses/${c.id}/lessons`, admin, { title: "沒有影音的教材", kind: "material" });
  const idx = (await call<{ lessons: { id: string; isShorts: boolean; isMaterial: boolean }[] }>("GET", "/search-index", admin)).data.lessons.filter((l) => l.isMaterial);
  assert.deepEqual(idx.map((l) => [l.id, l.isShorts]), [[withMedia, true]]);
});

test("列表「檔案」：只有附加檔案、沒有影音的教材會進單元索引並標 isFile（杜杜龍 2026-12-07）", async () => {
  const { call, login, env } = setup();
  const admin = await login("demo-admin");
  const c = (await call<CourseDetail>("POST", "/admin/courses", admin, { title: "一般課", hostUnit: "寰宇總部", status: "published" })).data;
  await call("PATCH", `/admin/courses/${c.id}`, admin, { status: "published" });
  const fileId = (await call<CourseDetail>("POST", `/admin/courses/${c.id}/lessons`, admin, { title: "講義", kind: "material" })).data.lessons.find((l) => l.title === "講義")!.id;
  await call("POST", `/admin/courses/${c.id}/lessons`, admin, { title: "空的教材", kind: "material" });
  const audioId = (await call<CourseDetail>("POST", `/admin/courses/${c.id}/lessons`, admin, { title: "錄音", kind: "material" })).data.lessons.find((l) => l.title === "錄音")!.id;
  await env.DB.prepare("INSERT INTO lesson_attachments (id, lesson_id, course_id, name, r2_key, size, content_type, kind, att_type, created_by) VALUES ('att1', ?, ?, 'a.pdf', 'file/x/a.pdf', 5, 'application/pdf', 'file', 'pdf', 'demo-admin')").bind(fileId, c.id).run();
  // 音檔不算「檔案」類（杜杜龍 2026-12-07）
  await env.DB.prepare("INSERT INTO lesson_attachments (id, lesson_id, course_id, name, r2_key, size, content_type, kind, att_type, created_by) VALUES ('att2', ?, ?, 'b.MP3', 'file/x/b.mp3', 5, 'application/octet-stream', 'file', 'file', 'demo-admin')").bind(audioId, c.id).run();
  const idx = (await call<{ lessons: { id: string; isFile: boolean; ready: boolean; isMaterial: boolean }[] }>("GET", "/search-index", admin)).data.lessons.filter((l) => l.isMaterial);
  assert.deepEqual(idx.map((l) => [l.id, l.isFile, l.ready]), [[fileId, true, true]]);
});
