import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { Env } from "../src/env.ts";
import { amounts, cleanConfig } from "../src/event.ts";
import { createTestDb } from "./sqlite-d1.ts";

const DEV_A = "deviceaaaaaaaaaaaaaa";
const DEV_B = "devicebbbbbbbbbbbbbb";

function setup() {
  const env: Env = { DB: createTestDb(), DEV_LOGIN: "on" };
  const call = async <T = any>(method: string, path: string, opt: { device?: string; who?: string; body?: unknown } = {}) => {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (opt.device) headers["x-hj-device"] = opt.device;
    if (opt.who) headers.authorization = `Bearer dev:${opt.who}`;
    const r = await handleApi(new Request("https://x/api" + path, { method, headers, body: opt.body ? JSON.stringify(opt.body) : undefined }), env);
    return { status: r.status, data: (await r.json()) as T };
  };
  return { env, call };
}
const order = { name: "王小明", referrer: "無", dishId: "dish-1", choice: "純素", upgrade: true, drink: "冰美式咖啡" };

test("示範活動：12/15 那一場的菜單、飲品、高湯選項都在", async () => {
  const { call } = setup();
  const r = await call("GET", "/events/pgc-1215", { device: DEV_A });
  assert.equal(r.status, 200);
  assert.equal(r.data.event.title, "新竹PGC試營運 球敘晚餐交流");
  assert.deepEqual(r.data.event.menu.map((m: any) => m.name), ["三杯杏鮑菇", "小卷米粉湯", "素紅燒牛肉麵", "西京燒鮭魚"]);
  assert.deepEqual(r.data.event.menu[0].choice.options, ["葷", "純素"]);
  assert.equal(r.data.event.upgrade.drinks.length, 6);
  assert.equal(r.data.event.serviceRate, 0.1);
});

test("點餐：金額由伺服器算（餐點＋升級＋10% 服務費），必填欄位伺服器也擋", async () => {
  const { call } = setup();
  const r = await call("POST", "/events/pgc-1215/orders", { device: DEV_A, body: { ...order, price: 1 } });
  assert.equal(r.status, 200);
  const o = r.data.orders[0];
  assert.equal(o.dishName, "三杯杏鮑菇", "括弧備註不寫入紀錄");
  assert.equal(o.total, 280 + 120 + 40);
  assert.equal(o.choice, "純素");
  assert.deepEqual(r.data.mine, [o.id]);
  assert.equal(amounts(360, 0, 0.1).total, 396);
  for (const [bad, msg] of [
    [{ ...order, name: " " }, "請輸入用餐人姓名"],
    [{ ...order, referrer: "" }, "請輸入介紹人姓名或勾選「無」"],
    [{ ...order, dishId: "x" }, "請選擇一項餐點"],
    [{ ...order, choice: "" }, "請選擇高湯：葷或純素"],
    [{ ...order, drink: "" }, "請選擇一種飲品"],
  ] as const) {
    const e = await call("POST", "/events/pgc-1215/orders", { device: DEV_A, body: bad });
    assert.equal(e.status, 400);
    assert.equal(e.data.error.message, msg);
  }
  // 不是三杯杏鮑菇就不存高湯；沒升級就不存飲品
  const r2 = await call("POST", "/events/pgc-1215/orders", { device: DEV_A, body: { ...order, dishId: "dish-2", upgrade: false } });
  const o2 = r2.data.orders[1];
  assert.equal(o2.choice, "");
  assert.equal(o2.drink, "");
  assert.equal(o2.total, 363);
});

test("自己的點餐才能改刪；公開資料不含裝置與會員編號", async () => {
  const { call } = setup();
  const id = (await call("POST", "/events/pgc-1215/orders", { device: DEV_A, body: order })).data.id;
  const other = await call("GET", "/events/pgc-1215", { device: DEV_B });
  assert.deepEqual(other.data.mine, []);
  assert.ok(!JSON.stringify(other.data).includes(DEV_A));
  assert.equal((await call("PATCH", `/orders/${id}`, { device: DEV_B, body: order })).status, 403);
  assert.equal((await call("DELETE", `/orders/${id}`, { device: DEV_B })).status, 403);
  const up = await call("PATCH", `/orders/${id}`, { device: DEV_A, body: { ...order, dishId: "dish-4", upgrade: false } });
  assert.equal(up.status, 200);
  assert.equal(up.data.orders[0].dishName, "西京燒鮭魚");
  assert.equal(up.data.orders[0].choice, "");
  // 管理員可以改所有人的
  assert.equal((await call("PATCH", `/orders/${id}`, { device: DEV_B, who: "admin1", body: order })).status, 200);
});

test("刪除後可復原；清空全部（管理員）後可一次復原", async () => {
  const { call } = setup();
  const a = (await call("POST", "/events/pgc-1215/orders", { device: DEV_A, body: order })).data.id;
  await call("POST", "/events/pgc-1215/orders", { device: DEV_B, body: { ...order, name: "李四" } });
  const del = await call("DELETE", `/orders/${a}`, { device: DEV_A });
  assert.equal(del.data.orders.length, 1);
  assert.equal((await call("POST", "/orders/restore", { device: DEV_B, body: { ids: [a] } })).data.restored, 0, "別人不能復原我的");
  const back = await call("POST", "/orders/restore", { device: DEV_A, body: { ids: [a] } });
  assert.equal(back.data.restored, 1);
  assert.equal(back.data.orders.length, 2);
  assert.equal((await call("POST", "/events/pgc-1215/clear", { device: DEV_A })).status, 401);
  assert.equal((await call("POST", "/events/pgc-1215/clear", { device: DEV_A, who: "amy" })).status, 403);
  const cl = await call("POST", "/events/pgc-1215/clear", { who: "admin1" });
  assert.equal(cl.data.orders.length, 0);
  assert.equal(cl.data.cleared.length, 2);
  const re = await call("POST", "/orders/restore", { who: "admin1", body: { ids: cl.data.cleared } });
  assert.equal(re.data.orders.length, 2);
});

test("關閉點餐：一般人不能新增修改刪除（伺服器擋），管理員可以；公告文字", async () => {
  const { call } = setup();
  const a = (await call("POST", "/events/pgc-1215/orders", { device: DEV_A, body: order })).data.id;
  assert.equal((await call("PUT", "/events/pgc-1215/status", { device: DEV_A, body: { closed: true } })).status, 401);
  const st = await call("PUT", "/events/pgc-1215/status", { who: "admin1", body: { closed: true, notice: "點餐已截止\n謝謝大家！" } });
  assert.equal(st.data.event.closed, true);
  assert.equal(st.data.event.notice, "點餐已截止\n謝謝大家！");
  const add = await call("POST", "/events/pgc-1215/orders", { device: DEV_B, body: order });
  assert.equal(add.status, 403);
  assert.equal(add.data.error.code, "closed");
  assert.equal((await call("PATCH", `/orders/${a}`, { device: DEV_A, body: order })).data.error.code, "closed");
  assert.equal((await call("DELETE", `/orders/${a}`, { device: DEV_A })).data.error.code, "closed");
  assert.equal((await call("POST", "/events/pgc-1215/orders", { device: DEV_B, who: "admin1", body: order })).status, 200);
  const open = await call("PUT", "/events/pgc-1215/status", { who: "admin1", body: { closed: false, notice: "x" } });
  assert.equal(open.data.event.closed, false);
});

test("登入後把這台裝置之前點的歸到會員名下：換手機登入也看得到", async () => {
  const { call } = setup();
  const a = (await call("POST", "/events/pgc-1215/orders", { device: DEV_A, body: order })).data.id;
  assert.equal((await call("POST", "/claim", { device: DEV_A })).status, 401);
  assert.equal((await call("POST", "/claim", { device: DEV_A, who: "amy" })).data.claimed, 1);
  const otherPhone = await call("GET", "/events/pgc-1215", { device: DEV_B, who: "amy" });
  assert.deepEqual(otherPhone.data.mine, [a]);
  assert.equal((await call("PATCH", `/orders/${a}`, { device: DEV_B, who: "amy", body: { ...order, name: "王大明" } })).status, 200);
  const me = await call("GET", "/me", { who: "amy" });
  assert.equal(me.data.admin, false);
  assert.equal((await call("GET", "/me", { who: "admin9" })).data.admin, true);
});

test("ADMIN_SUBS 列出的會員是管理員", async () => {
  const { env, call } = setup();
  env.ADMIN_SUBS = "m_boss, m_two";
  assert.equal((await call("GET", "/me", { who: "m_two" })).data.admin, true);
  assert.equal((await call("GET", "/me", { who: "m_three" })).data.admin, false);
});

test("活動管理：新增、編輯、刪除；首頁顯示開始時間最晚、沒隱藏的那一場", async () => {
  const { call } = setup();
  const cfg = { dateText: "1/20 (三) 18:00", place: "某餐廳", serviceRate: 0, menu: [{ name: "牛排", price: 500 }], upgrade: { enabled: false } };
  assert.equal((await call("POST", "/admin/events", { who: "amy", body: { id: "x1", title: "t", config: cfg } })).status, 403);
  assert.equal((await call("POST", "/admin/events", { who: "admin1", body: { id: "A B", title: "t", config: cfg } })).status, 400);
  assert.equal((await call("POST", "/admin/events", { who: "admin1", body: { id: "pgc-1215", title: "t", config: cfg } })).status, 409);
  const r = await call("POST", "/admin/events", { who: "admin1", body: { id: "dinner-0120", title: "一月聚餐", startsAt: "2027-01-20T18:00", config: cfg } });
  assert.equal(r.status, 200);
  const list = await call("GET", "/admin/events", { who: "admin1" });
  assert.deepEqual(list.data.events.map((e: any) => e.id), ["dinner-0120", "pgc-1215"]);
  const ev = await call("GET", "/events/dinner-0120", { device: DEV_A });
  assert.equal(ev.data.event.menu[0].name, "牛排");
  const o = await call("POST", "/events/dinner-0120/orders", { device: DEV_A, body: { name: "甲", referrer: "無", dishId: ev.data.event.menu[0].id } });
  assert.equal(o.data.orders[0].total, 500, "服務費 0、沒有升級套餐");
  assert.equal((await call("PUT", "/admin/events/dinner-0120", { who: "admin1", body: { title: "一月聚餐（改）", hidden: true, config: cfg } })).status, 200);
  assert.equal((await call("DELETE", "/admin/events/dinner-0120", { who: "admin1" })).status, 200);
  assert.equal((await call("GET", "/events/dinner-0120", { device: DEV_A })).status, 404);
});

test("設定整理：不合法的菜單、子選項、服務費都會被修正", () => {
  const c = cleanConfig({ serviceRate: 9, menu: [{ id: "a", name: "甲", price: -5, choice: { options: "葷、素、葷" } }, { id: "a", name: "乙", price: "120" }, { name: "" }], upgrade: { enabled: "1", drinks: "熱茶\n冰茶" } });
  assert.equal(c.serviceRate, 0.5);
  assert.equal(c.menu.length, 2);
  assert.equal(c.menu[0]!.price, 0);
  assert.deepEqual(c.menu[0]!.choice!.options, ["葷", "素"]);
  assert.notEqual(c.menu[1]!.id, "a", "重複的編號會換新的");
  assert.equal(c.upgrade.enabled, true);
  assert.deepEqual(c.upgrade.drinks, ["熱茶", "冰茶"]);
});

test("管理員邀請網址：24 小時、只能一人使用；接受後成為管理員；名單內的管理員與超級管理員可以刪除", async () => {
  const { env, call } = setup();
  assert.equal((await call("POST", "/admin/invites", { who: "amy" })).status, 403, "不是管理員不能邀請");
  const inv = await call("POST", "/admin/invites", { who: "super1" });
  assert.equal(inv.status, 200);
  assert.match(inv.data.url, /^https:\/\/x\/admin-invite\/[a-z0-9]{12,40}$/);
  const code = inv.data.code;
  assert.equal((await call("GET", `/admin-invite/${code}`)).data.state, "ok");
  assert.equal((await call("POST", `/admin-invite/${code}/accept`)).status, 401, "要先登入");
  assert.equal((await call("GET", "/me", { who: "amy" })).data.admin, false);
  assert.equal((await call("POST", `/admin-invite/${code}/accept`, { who: "amy" })).status, 200);
  assert.equal((await call("GET", "/me", { who: "amy" })).data.admin, true);
  assert.equal((await call("POST", `/admin-invite/${code}/accept`, { who: "amy" })).status, 200, "同一人再按一次沒關係");
  const used = await call("POST", `/admin-invite/${code}/accept`, { who: "bob" });
  assert.equal(used.status, 410);
  assert.equal((await call("GET", `/admin-invite/${code}`, { who: "bob" })).data.state, "used");
  // 名單內的管理員也能邀請；過期的不能用
  const inv2 = (await call("POST", "/admin/invites", { who: "amy" })).data.code;
  await env.DB.prepare("UPDATE admin_invites SET expires_at = 1 WHERE code = ?").bind(inv2).run();
  assert.equal((await call("POST", `/admin-invite/${inv2}/accept`, { who: "bob" })).data.error.code, "expired");
  const inv3 = (await call("POST", "/admin/invites", { who: "amy" })).data.code;
  assert.equal((await call("POST", `/admin-invite/${inv3}/accept`, { who: "bob" })).status, 200);
  const list = await call("GET", "/admin/admins", { who: "bob" });
  assert.deepEqual(list.data.admins.map((a: any) => a.sub), ["amy", "bob"]);
  assert.equal(list.data.admins[1].me, true);
  assert.equal(list.data.meSuper, false);
  assert.equal((await call("GET", "/admin/admins", { who: "super1" })).data.meSuper, true);
  // 刪除：不是管理員不能刪；超級管理員不在名單內刪不到
  assert.equal((await call("DELETE", "/admin/admins/amy", { who: "carl" })).status, 403);
  assert.equal((await call("DELETE", "/admin/admins/super1", { who: "bob" })).status, 404);
  assert.equal((await call("DELETE", "/admin/admins/amy", { who: "bob" })).status, 200);
  assert.equal((await call("GET", "/me", { who: "amy" })).data.admin, false);
  assert.equal((await call("GET", "/me", { who: "super1" })).data.admin, true, "超級管理員永遠是管理員");
});

test("中央超級管理員：讀本人職務 eligibility/context 的 super_admin（杜杜龍 2026-12-16 回報已登入卻不是管理員）", async () => {
  const { isSuper, setCentralFetch } = await import("../src/central.ts");
  const env: Env = { DB: createTestDb() };
  const calls: string[] = [];
  setCentralFetch(async (url) => {
    calls.push(url);
    if (url.endsWith("/v1/eligibility/context")) return new Response(JSON.stringify({ member_id: "m_boss", roles: [{ role: "super_admin" }] }), { status: 200 });
    return new Response("{}", { status: 400 });
  });
  assert.equal(await isSuper(env, { sub: "m_boss", token: "t" }), true);
  setCentralFetch(async (url) => (url.endsWith("/v1/eligibility/context") ? new Response(JSON.stringify({ member_id: "m_x", roles: [{ role: "reviewer" }] }), { status: 200 }) : new Response("{}", { status: 403 })));
  assert.equal(await isSuper(env, { sub: "m_x", token: "t" }), false);
  assert.ok(calls.some((u) => u.includes("/v1/eligibility/context")));
});
