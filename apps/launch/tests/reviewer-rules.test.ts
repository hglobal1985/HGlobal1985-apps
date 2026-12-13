import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { Order, ReviewerRules } from "../src/contract.ts";
import type { Env } from "../src/d1.ts";
import { normName } from "../src/core/reviewer-rules.ts";
import { createTestDb } from "./sqlite-d1.ts";

function setup() {
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on" };
  const call = async <T = Record<string, unknown>,>(method: string, path: string, opts: { token?: string; body?: unknown } = {}) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", { body: { sub } })).data.token;
  return { call, login, env };
}

test("名字比對不分大小寫、全半形與空白", () => {
  assert.equal(normName(" 王 儷凱 "), normName("王儷凱"));
  assert.equal(normName("ＡＢＣ"), normName("abc"));
});

test("審核人員規則：相同中心的報名由指定的審核人員審核並收到通知", async () => {
  const { call, login, env } = setup();
  const [admin, desk, taipei, taichung] = await Promise.all(["demo-admin", "demo-desk", "demo-student", "demo-silver"].map(login));
  await call("GET", "/me", { token: desk });
  assert.equal((await call("POST", "/admin/reviewer-rules", { token: desk, body: { kind: "center", value: "台北中心", memberSub: "demo-desk" } })).status, 403, "只有超級管理員可以設定");
  const r = await call<ReviewerRules>("POST", "/admin/reviewer-rules", { token: admin, body: { kind: "center", value: "台北中心", memberSub: "demo-desk", memberName: "窗口" } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.groups.map((g) => [g.kind, g.value, g.reviewers.map((x) => x.sub)]), [["center", "台北中心", ["demo-desk"]]]);
  const [o1] = (await call<Order[]>("POST", "/orders", { token: taipei, body: { courseIds: ["share"] } })).data;
  const [o2] = (await call<Order[]>("POST", "/orders", { token: taichung, body: { courseIds: ["share"] } })).data;
  const tasks = (await env.DB.prepare("SELECT title FROM notifications WHERE recipient_sub = 'demo-desk' AND type = 'task'").all<{ title: string }>()).results;
  assert.equal(tasks.length, 1, "只通知負責中心的報名");
  assert.deepEqual((await call<Order[]>("GET", "/admin/orders", { token: desk })).data.map((o) => o.id), [o1.id]);
  assert.ok(o2.id);
  // 移除後就看不到
  await call("POST", "/admin/reviewer-rules", { token: admin, body: { kind: "center", value: "台北中心", memberSub: "demo-desk", remove: true } });
  assert.equal((await call("GET", "/admin/orders", { token: desk })).status, 403);
});

test("報名人數統計：只有人數、沒有金額", async () => {
  const { call, login } = setup();
  const [admin, taipei] = await Promise.all(["demo-admin", "demo-student"].map(login));
  await call("POST", "/orders", { token: taipei, body: { courseIds: ["share"] } });
  const s = await call<Record<string, unknown> & { totals: { orders: number }; months: unknown[]; hours: unknown[] }>("GET", "/admin/reg-stats", { token: admin });
  assert.equal(s.status, 200);
  assert.equal(s.data.totals.orders, 1);
  assert.equal(s.data.months.length, 12);
  assert.equal(s.data.hours.length, 24);
  assert.ok(!JSON.stringify(s.data).includes("twd"));
});

test("你是指 X 嗎：只差一個字才算", async () => {
  const { editWithin1, nearNorm } = await import("../src/core/upline-hints.ts");
  assert.equal(editWithin1(nearNorm("王小名"), nearNorm("王小明")), true);
  assert.equal(editWithin1(nearNorm("王 小明"), nearNorm("王小明")), true);
  assert.equal(editWithin1(nearNorm("王明"), nearNorm("王小明")), true);
  assert.equal(editWithin1(nearNorm("李大華"), nearNorm("王小明")), false);
  assert.equal(editWithin1(nearNorm("ＡＢＣ"), nearNorm("abc")), true);
});

test("可能是同一個人：只差一個字才列、人數多的保留、排除過的不列", async () => {
  const { findMergePairs, mergePairKey } = await import("../src/core/name-merge.ts");
  const groups = [
    { name: "王小明", aliases: [], memberCount: 42 },
    { name: "王小名", aliases: [], memberCount: 3 },
    { name: "李大華", aliases: [], memberCount: 10 },
    { name: "陳 怡君", aliases: [], memberCount: 2 },
    { name: "陳怡君", aliases: [], memberCount: 8 },
  ];
  const out = findMergePairs("upline_platinum", groups, new Set());
  assert.equal(out.length, 2);
  const w = out.find((x) => x.keep.name === "王小明")!;
  assert.equal(w.drop.name, "王小名");
  assert.equal(out.find((x) => x.keep.name === "陳怡君")!.drop.name, "陳 怡君");
  const again = findMergePairs("upline_platinum", groups, new Set([mergePairKey("upline_platinum", "王小名", "王小明")]));
  assert.equal(again.length, 1);
});
