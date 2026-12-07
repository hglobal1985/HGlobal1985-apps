import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { CourseDetail, CourseSummary } from "../src/contract.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

test("品牌可複選（杜杜龍 2026-12-07）：課程卡與區塊都能選多個品牌，第一個當封面；刪除品牌只拿掉那一個", async () => {
  const db = createTestDb();
  const env: Env = { DB: db, DEMO_LOGIN: "on" };
  const call = async <T = Record<string, unknown>,>(method: string, path: string, opts: { token?: string; body?: unknown } = {}) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const admin = (await call<{ token: string }>("POST", "/auth/demo", { body: { sub: "demo-admin" } })).data.token;
  const brand = async (name: string) => {
    const { id } = (await call<{ id: string }>("POST", "/admin/brand-logos", { token: admin, body: { name } })).data;
    await db.prepare("UPDATE brand_logos SET logo_key = 'brand/x/a.png' WHERE id = ?").bind(id).run();
    return id;
  };
  const a = await brand("雅姿");
  const n = await brand("紐崔萊");
  const c = (await call<CourseDetail>("POST", "/admin/courses", { token: admin, body: { title: "雙品牌課", status: "published", brandIds: [n, a] } })).data;
  const find = async () => (await call<CourseSummary[]>("GET", "/courses", { token: admin })).data.find((x) => x.id === c.id)!;
  let f = await find();
  assert.deepEqual([f.brandIds, f.brandNames, f.brandId, f.brandName], [[n, a], ["紐崔萊", "雅姿"], n, "紐崔萊"], "依勾選順序；第一個＝封面品牌");
  assert.ok(f.brand, "沒上傳封面用第一個品牌 logo");
  assert.equal((await call("PATCH", `/admin/courses/${c.id}`, { token: admin, body: { brandIds: [a, "nope"] } })).status, 400, "有不存在的品牌就擋下");
  await call("PATCH", `/admin/courses/${c.id}`, { token: admin, body: { brandIds: [a, a, n] } });
  assert.deepEqual((await find()).brandIds, [a, n], "重複的只留一個");
  await call("PATCH", `/admin/courses/${c.id}`, { token: admin, body: { brandId: n } });
  assert.deepEqual((await find()).brandIds, [n], "舊版 App 送單一 brandId 也接受");
  await call("PATCH", `/admin/courses/${c.id}`, { token: admin, body: { brandIds: [a, n] } });
  // 區塊也能複選
  const list = (await call<CourseDetail>("POST", "/admin/courses", { token: admin, body: { isList: true, title: "新品", series: "新品" } })).data;
  await call("POST", `/admin/courses/${list.id}/lessons`, { token: admin, body: { kind: "section", title: "保養", brandIds: [a, n] } });
  const blk = (await call<CourseSummary[]>("GET", "/courses", { token: admin })).data.find((x) => x.id === list.id)!.blocks[0]!;
  assert.deepEqual([blk.brandId, blk.brandIds], [a, [a, n]]);
  // 刪除品牌：只從清單拿掉它，第一個改成剩下的
  await call("DELETE", `/admin/brand-logos/${a}`, { token: admin });
  f = await find();
  assert.deepEqual([f.brandIds, f.brandId], [[n], n]);
  const blk2 = (await call<CourseSummary[]>("GET", "/courses", { token: admin })).data.find((x) => x.id === list.id)!.blocks[0]!;
  assert.deepEqual([blk2.brandId, blk2.brandIds], [n, [n]]);
  await call("PATCH", `/admin/courses/${c.id}`, { token: admin, body: { brandIds: [] } });
  f = await find();
  assert.deepEqual([f.brandIds, f.brandId, f.brand], [[], null, null], "清空＝沒有品牌");
});
