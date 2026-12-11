import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { CourseDetail } from "../src/contract.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

test("課程類手動報名＝訂閱：新章節、時間地點更新都通知已報名者；清單類不能報名", async () => {
  const db = createTestDb();
  const env: Env = { DB: db, DEMO_LOGIN: "on" };
  const call = async <T = Record<string, unknown>,>(method: string, path: string, opts: { token?: string; body?: unknown } = {}) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const tok = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", { body: { sub } })).data.token;
  const admin = await tok("demo-admin");
  const a = await tok("demo-student");
  const b = await tok("demo-silver");
  const c = (await call<CourseDetail>("POST", "/admin/courses", { token: admin, body: { title: "訂閱課", teacher: "王", status: "published", priceTwd: 0 } })).data;
  await call("POST", "/orders", { token: a, body: { courseIds: [c.id] } });
  await call("POST", `/admin/courses/${c.id}/lessons`, { token: admin, body: { title: "新的一堂" } });
  const titles = async (t: string) => (await call<{ title: string }[]>("GET", "/notifications", { token: t })).data.map((n) => n.title);
  assert.ok((await titles(a)).some((t) => t.includes("有新教材")), "已報名者收到新章節通知");
  assert.ok(!(await titles(b)).some((t) => t.includes("有新教材")), "沒報名的人不通知");
  await call("PATCH", `/admin/courses/${c.id}`, { token: admin, body: { location: "新地點" } });
  assert.ok((await titles(a)).some((t) => t.includes("時間或地點有更新")));
  // 清單類：不能報名
  const l = (await call<CourseDetail>("POST", "/admin/courses", { token: admin, body: { title: "素材", isList: true } })).data;
  assert.equal(l.status, "published", "新增素材清單自動直接上架");
  assert.equal((await call("POST", "/orders", { token: a, body: { courseIds: [l.id] } })).status, 400);
});

test("素材系列手動排序：只有超級管理員、只能排這個系列的項目", async () => {
  const db = createTestDb();
  const env: Env = { DB: db, DEMO_LOGIN: "on" };
  const call = async <T = Record<string, unknown>,>(method: string, path: string, opts: { token?: string; body?: unknown } = {}) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const tok = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", { body: { sub } })).data.token;
  const admin = await tok("demo-admin");
  const student = await tok("demo-student");
  const mk = async (title: string) => (await call<CourseDetail>("POST", "/admin/courses", { token: admin, body: { title, isList: true, series: "新品" } })).data.id;
  const [a, b, c] = [await mk("甲"), await mk("乙"), await mk("丙")];
  assert.equal((await call("POST", "/admin/series-order", { token: student, body: { series: "新品", ids: [c, b, a] } })).status, 403);
  assert.equal((await call("POST", "/admin/series-order", { token: admin, body: { series: "新品", ids: [c, b, "nope"] } })).status, 400);
  assert.equal((await call("POST", "/admin/series-order", { token: admin, body: { series: "新品", ids: [c, a, b] } })).status, 200);
  const list = (await call<{ id: string; seriesOrder: number }[]>("GET", "/courses", { token: admin })).data.filter((x) => [a, b, c].includes(x.id));
  assert.deepEqual(list.sort((x, y) => x.seriesOrder - y.seriesOrder).map((x) => x.id), [c, a, b]);
});

test("品牌 logo：後台建立與設定；勾選使用且分類對得上的課程才有品牌封面", async () => {
  const db = createTestDb();
  const env: Env = { DB: db, DEMO_LOGIN: "on" };
  const call = async <T = Record<string, unknown>,>(method: string, path: string, opts: { token?: string; body?: unknown } = {}) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const tok = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", { body: { sub } })).data.token;
  const admin = await tok("demo-admin");
  const student = await tok("demo-student");
  assert.equal((await call("GET", "/admin/brand-logos", { token: student })).status, 403);
  const { id } = (await call<{ id: string }>("POST", "/admin/brand-logos", { token: admin, body: { name: "雅姿" } })).data;
  assert.equal((await call("PATCH", `/admin/brand-logos/${id}`, { token: admin, body: { bgColor: "#FFFFFF" } })).status, 200);
  assert.equal((await call("PATCH", `/admin/brand-logos/${id}`, { token: admin, body: { bgColor: "red" } })).status, 400);
  assert.equal((await call("PATCH", `/admin/brand-logos/${id}`, { token: admin, body: { bgColorDark: "dark" } })).status, 400, "深色底色格式錯誤");
  assert.equal((await call("PATCH", `/admin/brand-logos/${id}`, { token: student, body: { bgColorDark: "#111111" } })).status, 403);
  assert.equal((await call("PATCH", `/admin/brand-logos/${id}`, { token: admin, body: { bgColorDark: "#1b1f1e" } })).status, 200);
  await db.prepare("UPDATE brand_logos SET logo_key = 'brand/x/a.png' WHERE id = ?").bind(id).run(); // 圖片上傳需要 R2，測試直接寫入
  const c = (await call<CourseDetail>("POST", "/admin/courses", { token: admin, body: { title: "美容課", teacher: "王", status: "published", category: "美容、新人" } })).data;
  const find = async () => (await call<{ id: string; brand: { bgColor: string } | null; brandId: string | null; brandName: string | null }[]>("GET", "/courses", { token: admin })).data.find((x) => x.id === c.id)!;
  assert.equal((await find()).brand, null, "沒選品牌不使用");
  assert.equal((await call("PATCH", `/admin/courses/${c.id}`, { token: admin, body: { brandId: "nope" } })).status, 400);
  await call("PATCH", `/admin/courses/${c.id}`, { token: admin, body: { brandId: id } });
  const f = await find();
  assert.deepEqual([f.brandId, f.brandName, f.brand?.bgColor], [id, "雅姿", "#FFFFFF"]);
  assert.equal((f.brand as { bgColorDark: string | null } | null)?.bgColorDark, "#1B1F1E", "課程資料帶出深色模式底色");
  assert.equal(((await call<{ id: string; bgColorDark: string | null }[]>("GET", "/admin/brand-logos", { token: admin })).data.find((b) => b.id === id))?.bgColorDark, "#1B1F1E");
  await call("PATCH", `/admin/brand-logos/${id}`, { token: admin, body: { bgColorDark: "" } });
  assert.equal(((await find()).brand as { bgColorDark: string | null } | null)?.bgColorDark, null, "清空＝不設定");
  assert.deepEqual((await call<{ id: string; name: string }[]>("GET", "/brands")).data, [{ id, name: "雅姿" }]);
  await call("PATCH", `/admin/courses/${c.id}`, { token: admin, body: { category: "會議" } });
  assert.ok((await find()).brand, "品牌與分類無關");
  await call("DELETE", `/admin/brand-logos/${id}`, { token: admin });
  assert.equal((await find()).brandId, null, "刪除品牌後課程清空");
});
