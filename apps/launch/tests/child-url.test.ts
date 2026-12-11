import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { backfillMatUrls } from "../src/core/course-admin.ts";
import { createTestDb } from "./sqlite-d1.ts";

test("系列子課程網址最末端：依活動日期自動編數字，可切換成年份，切換後舊網址仍認得", async () => {
  const db = createTestDb();
  const env = { DB: db, DEMO_LOGIN: "on" } as never;
  const call = async (method: string, path: string, body?: unknown, token?: string) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: res.status, data: (await res.json()) as Record<string, unknown> };
  };
  const admin = ((await call("POST", "/auth/demo", { sub: "demo-admin" })).data as { token: string }).token;
  const mk = async (title: string, start: string) => {
    const c = await call("POST", "/admin/courses", { title }, admin);
    await call("PATCH", `/admin/courses/${c.data.id}`, { series: "旅行系列", eventStart: start, eventEnd: start }, admin);
    return String(c.data.id);
  };
  // 建立順序和活動日期順序不同：晚辦的先建立
  const c3 = await mk("第3屆", "2026-06-13");
  const c1 = await mk("第1屆", "2025-06-28");
  const c2 = await mk("第2屆", "2025-12-20");
  await call("PUT", "/admin/short-links", { kind: "series", value: "旅行系列", slug: "Trip" }, admin);
  await backfillMatUrls(db as never);
  const mats = async () => Object.fromEntries(((await db.prepare("SELECT id, mat_url FROM courses WHERE series = '旅行系列'").all<{ id: string; mat_url: string | null }>()).results).map((r) => [r.id, r.mat_url]));
  assert.deepEqual(await mats(), { [c1]: "1", [c2]: "2", [c3]: "3" }); // 依活動日期先後，不是建立順序
  const d = await call("GET", `/courses/${c2}`, undefined, admin);
  assert.equal(d.data.pagePath, "Trip/2");
  // 切成年份
  assert.equal((await call("PUT", "/admin/series-settings", { series: "旅行系列", childUrl: "year" }, admin)).status, 200);
  assert.deepEqual(await mats(), { [c1]: "2025", [c2]: "2025-2", [c3]: "2026" });
  // 舊的數字網址仍然找得到同一門課
  const old = await call("GET", "/short-links/Trip/2");
  assert.equal(old.data.courseId, c2);
  // 切回數字：回到 1、2、3
  await call("PUT", "/admin/series-settings", { series: "旅行系列", childUrl: "number" }, admin);
  assert.deepEqual(await mats(), { [c1]: "1", [c2]: "2", [c3]: "3" });
});

test("活動年份：沒有活動日期的課程改用標題裡的西元年", async () => {
  const { yearOfCourse } = await import("../src/core/course-admin.ts");
  assert.equal(yearOfCourse(null, "2017年安麗傑出創業者表揚大會"), "2017");
  assert.equal(yearOfCourse("2026-12-05", "隨便"), "2026");
  assert.equal(yearOfCourse(null, "更多鑽石表揚演講"), undefined);
  assert.equal(yearOfCourse(null, "第12345號"), undefined);
  const { yearMonthOfCourse } = await import("../src/core/course-admin.ts");
  assert.deepEqual(yearMonthOfCourse(null, "銅章會議2026年11月15日"), { y: "2026", m: "11", d: "15" });
  assert.deepEqual(yearMonthOfCourse(null, "銅章會議2026年3月"), { y: "2026", m: "03", d: undefined });
});

test("活動年月 202611、系列指導單位強制一致", async () => {
  const db = createTestDb({ firstLesson: false });
  const env = { DB: db, DEMO_LOGIN: "on" } as never;
  const call = async (method: string, path: string, body?: unknown, token?: string) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: res.status, data: (await res.json()) as Record<string, unknown> };
  };
  const admin = ((await call("POST", "/auth/demo", { sub: "demo-admin" })).data as { token: string }).token;
  const mk = async (title: string, extra: Record<string, unknown> = {}) => {
    const c = await call("POST", "/admin/courses", { title }, admin);
    await call("PATCH", `/admin/courses/${c.data.id}`, { series: "銅章", ...extra }, admin);
    return String(c.data.id);
  };
  const a = await mk("銅章會議2026年11月");
  const b = await mk("銅章會議2026年10月", { eventStart: "2026-10-15", eventEnd: "2026-10-15" });
  await call("PUT", "/admin/short-links", { kind: "series", value: "銅章", slug: "Bronze" }, admin);
  await backfillMatUrls(db as never);
  assert.equal((await call("PUT", "/admin/series-settings", { series: "銅章", childUrl: "month" }, admin)).status, 200);
  const mat = async (id: string) => (await db.prepare("SELECT mat_url FROM courses WHERE id = ?").bind(id).first<{ mat_url: string }>())!.mat_url;
  assert.equal(await mat(a), "202611");
  assert.equal(await mat(b), "202610");
  // 年月日：有活動日期用 20261015；只有標題年月的退回 202611
  assert.equal((await call("PUT", "/admin/series-settings", { series: "銅章", childUrl: "day" }, admin)).status, 200);
  assert.equal(await mat(b), "20261015");
  assert.equal(await mat(a), "202611");
  // 指導單位：設定後新舊課程一起變，之後新增、修改也維持
  assert.equal((await call("PUT", "/admin/series-settings", { series: "銅章", guidanceUnit: "寰宇總部" }, admin)).status, 200);
  const gu = async (id: string) => (await db.prepare("SELECT guidance_unit FROM courses WHERE id = ?").bind(id).first<{ guidance_unit: string }>())!.guidance_unit;
  assert.equal(await gu(a), "寰宇總部");
  const c = await mk("銅章會議2026年12月");
  assert.equal(await gu(c), "寰宇總部");
  await call("PATCH", `/admin/courses/${c}`, { guidanceUnit: "" }, admin);
  assert.equal(await gu(c), "寰宇總部", "系列有設定時，課程自己改不掉");
});
