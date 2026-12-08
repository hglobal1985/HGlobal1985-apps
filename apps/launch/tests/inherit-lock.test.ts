import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 上層鎖住（杜杜龍 2026-12-08）：系列卡的主辦單位統一整個系列；區塊的分類＝自己的＋教材卡的。
test("系列主辦單位：設定後新舊教材卡一律跟系列、教材卡改不掉；取消後各自設定", async () => {
  const db = createTestDb();
  const env = { DB: db, DEMO_LOGIN: "on" } as never;
  const call = async (method: string, path: string, body?: unknown, token?: string) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: res.status, data: (await res.json()) as Record<string, unknown> };
  };
  const admin = ((await call("POST", "/auth/demo", { sub: "demo-admin" })).data as { token: string }).token;
  const host = async (id: string) => (await db.prepare("SELECT host_unit FROM courses WHERE id = ?").bind(id).first<{ host_unit: string }>())!.host_unit;
  const a = String((await call("POST", "/admin/courses", { title: "甲", series: "鎖定系列", hostUnit: "" }, admin)).data.id);
  assert.equal(await host(a), "");
  const put = await call("PUT", "/admin/series-settings", { series: "鎖定系列", hostUnit: "寰宇總部" }, admin);
  assert.equal(put.status, 200);
  assert.equal(put.data.hostChanged, 1);
  assert.equal(await host(a), "寰宇總部", "舊教材卡一起改");
  const list = (await call("GET", "/series-settings")).data as unknown as { series: string; hostUnit: string }[];
  assert.equal(list.find((x) => x.series === "鎖定系列")?.hostUnit, "寰宇總部");
  await call("PATCH", `/admin/courses/${a}`, { hostUnit: "" }, admin);
  assert.equal(await host(a), "寰宇總部", "教材卡改不掉");
  const b = String((await call("POST", "/admin/courses", { title: "乙", series: "鎖定系列", hostUnit: "" }, admin)).data.id);
  assert.equal(await host(b), "寰宇總部", "新教材卡跟系列");
  const c = String((await call("POST", "/admin/courses", { title: "丙", hostUnit: "" }, admin)).data.id);
  await call("PATCH", `/admin/courses/${c}`, { series: "鎖定系列" }, admin);
  assert.equal(await host(c), "寰宇總部", "移進系列也跟系列");
  await call("PUT", "/admin/series-settings", { series: "鎖定系列", hostUnit: "" }, admin);
  await call("PATCH", `/admin/courses/${a}`, { hostUnit: "" }, admin);
  assert.equal(await host(a), "", "取消系列主辦單位後教材卡可以各自設定");
});

test("區塊的分類＝自己的＋教材卡的（教材卡的固定帶著）", async () => {
  const db = createTestDb();
  const env = { DB: db, DEMO_LOGIN: "on" } as never;
  const call = async (method: string, path: string, body?: unknown, token?: string) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: res.status, data: (await res.json()) as Record<string, unknown> };
  };
  const admin = ((await call("POST", "/auth/demo", { sub: "demo-admin" })).data as { token: string }).token;
  const id = String((await call("POST", "/admin/courses", { title: "清單", category: "產品" }, admin)).data.id);
  const blk = await call("POST", `/admin/courses/${id}/lessons`, { kind: "section", title: "區塊一", inSheet: true, categories: "活動" }, admin);
  assert.equal(blk.status < 300, true, JSON.stringify(blk.data));
  const { loadBlocks } = await import("../src/core/base.ts");
  const blocks = (await loadBlocks(db as never)).get(id) ?? [];
  assert.equal(blocks[0]?.categories, "活動、產品");
});
