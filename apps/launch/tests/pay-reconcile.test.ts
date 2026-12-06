import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { Notice, Order, ReconcileReport, ReviewDesk, ReviewGroup } from "../src/contract.ts";
import type { Env } from "../src/d1.ts";
import { payReminders } from "../src/pay-reminders.ts";
import { createTestDb } from "./sqlite-d1.ts";

/** 通知重新規劃第 2 階段（杜杜龍 2026-12-06）：繳費方式、回報金額、開通必填（C）、收款人與對帳、未繳費提醒。 */
function setup() {
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on" };
  const raw = (method: string, path: string, opts: { token?: string; body?: unknown } = {}) =>
    handleApi(
      new Request(`https://learn.test/api/v2${path}`, {
        method,
        headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      }),
      env,
    );
  const call = async <T = Record<string, unknown>,>(method: string, path: string, opts: { token?: string; body?: unknown } = {}) => {
    const res = await raw(method, path, opts);
    return { status: res.status, data: (await res.json()) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", { body: { sub } })).data.token;
  return { raw, call, login, env };
}

/** 總部群組「分享課」：台北中心的收費窗口＝demo-desk；套用到 share（680 元）。 */
async function withGroup(call: ReturnType<typeof setup>["call"], admin: string, desk: string) {
  await call("GET", "/me", { token: desk });
  const gid = (await call<ReviewGroup[]>("POST", "/admin/review-groups", { token: admin, body: { name: "分享課" } })).data[0]!.id;
  await call("POST", `/admin/review-groups/${gid}/members`, { token: admin, body: { memberSub: "demo-desk", duty: "collect", center: "台北中心" } });
  await call("GET", "/me", { token: desk }); // 窗口登入後名單才有姓名
  await call("PATCH", "/admin/courses/share", { token: admin, body: { reviewGroupId: gid, guidanceUnit: "寰宇總部", hostUnit: "台北中心" } });
  return gid;
}

test("繳費方式：設在審核群組、學員中心那一份優先（沒有就用全部中心的），課程可加備註；只有群組管理者能改", async () => {
  const { call, login } = setup();
  const [admin, desk, pres, taipei, taichung] = await Promise.all(["demo-admin", "demo-desk", "demo-president", "demo-student", "demo-silver"].map(login));
  const gid = await withGroup(call, admin, desk);
  assert.equal((await call("PUT", `/admin/review-groups/${gid}/pay`, { token: pres, body: { center: "台北中心", account: "1" } })).status, 403, "總部群組只有總部能改");
  await call("PUT", `/admin/review-groups/${gid}/pay`, { token: admin, body: { center: "", bank: "總部銀行 000", account: "000-111", holder: "寰宇總部", note: "" } });
  const groups = (await call<ReviewGroup[]>("PUT", `/admin/review-groups/${gid}/pay`, { token: admin, body: { center: "台北中心", bank: "台北銀行 012", account: "1234-5678", holder: "台北窗口", note: "現場繳費：週六 9:00 前交給櫃台" } })).data;
  assert.deepEqual(
    groups[0]!.pay.map((p) => [p.centerLabel, p.account]),
    [
      ["", "000-111"],
      ["台北中心", "1234-5678"],
    ],
  );
  const desk2 = (await call<ReviewDesk>("PUT", "/admin/courses/share/pay-note", { token: admin, body: { payNote: "請在轉帳備註寫姓名" } })).data;
  assert.equal(desk2.payNote, "請在轉帳備註寫姓名");

  const [o1] = (await call<Order[]>("POST", "/orders", { token: taipei, body: { courseIds: ["share"] } })).data;
  const [o2] = (await call<Order[]>("POST", "/orders", { token: taichung, body: { courseIds: ["share"] } })).data;
  const d1 = (await call<Order>("GET", `/orders/${o1!.id}`, { token: taipei })).data;
  assert.deepEqual(d1.payInfo, { bank: "台北銀行 012", account: "1234-5678", holder: "台北窗口", note: "現場繳費：週六 9:00 前交給櫃台" }, "台北學員看到台北的帳戶");
  assert.equal(d1.payNote, "請在轉帳備註寫姓名");
  assert.deepEqual(d1.collectors, ["測試窗口"]);
  assert.equal((await call<Order>("GET", `/orders/${o2!.id}`, { token: taichung })).data.payInfo?.account, "000-111", "台中沒有設定＝用全部中心共用的");
  // 四欄都空白＝刪除那一份 → 台北學員改看到共用的
  await call("PUT", `/admin/review-groups/${gid}/pay`, { token: admin, body: { center: "台北中心", bank: "", account: "", holder: "", note: "" } });
  assert.equal((await call<Order>("GET", `/orders/${o1!.id}`, { token: taipei })).data.payInfo?.account, "000-111");
});

test("回報繳費含金額；學員有回報時開通直接沿用回報的金額與方式，收款人預設為該中心收費窗口；沒回報要填實收與方式（第 5 題 C）", async () => {
  const { call, login } = setup();
  const [admin, desk, taipei, taichung] = await Promise.all(["demo-admin", "demo-desk", "demo-student", "demo-silver"].map(login));
  await withGroup(call, admin, desk);
  const [o1] = (await call<Order[]>("POST", "/orders", { token: taipei, body: { courseIds: ["share"] } })).data;
  assert.equal((await call("POST", `/orders/${o1!.id}/payments`, { token: taipei, body: { method: "linepay", paidAt: "2026-12-05T10:00:00+08:00", amountTwd: -1 } })).status, 400, "金額不合理擋下");
  const reported = (await call<Order>("POST", `/orders/${o1!.id}/payments`, { token: taipei, body: { method: "linepay", paidAt: "2026-12-05T10:00:00+08:00", amountTwd: 600 } })).data;
  assert.equal(reported.payments?.at(-1)?.amountTwd, 600);
  const tasks = (await call<{ reviews: Order[] }>("GET", "/my/tasks", { token: desk })).data.reviews;
  assert.equal(tasks[0]?.payments?.at(-1)?.amountTwd, 600, "待辦卡片看得到學員回報的金額");
  // 一鍵確認：不帶金額與方式 → 用學員回報的（LINE Pay → online）
  const opened = (await call<Order>("POST", `/admin/orders/${o1!.id}/review`, { token: admin, body: { action: "paid" } })).data;
  assert.deepEqual([opened.status, opened.paidTwd, opened.payMethod, opened.collectorName], ["opened", 600, "online", "測試窗口"], "收款人預設＝台北的收費窗口");

  // 台中學員沒回報：一定要填實收金額與收款方式；可以指定收款人
  const [o2] = (await call<Order[]>("POST", "/orders", { token: taichung, body: { courseIds: ["share"] } })).data;
  assert.equal((await call("POST", `/admin/orders/${o2!.id}/review`, { token: admin, body: { action: "paid", paidTwd: 680 } })).status, 400);
  assert.equal((await call("POST", `/admin/orders/${o2!.id}/review`, { token: admin, body: { action: "paid", payMethod: "cash" } })).status, 400);
  const o2ok = (await call<Order>("POST", `/admin/orders/${o2!.id}/review`, { token: admin, body: { action: "paid", payMethod: "cash", paidTwd: 680, collector: "台中王姐" } })).data;
  assert.deepEqual([o2ok.paidTwd, o2ok.payMethod, o2ok.collectorName], [680, "cash", "台中王姐"]);
  // VIP 不需要金額
  const [o3] = (await call<Order[]>("POST", "/orders", { token: await login("demo-outsider"), body: { courseIds: ["share"] } })).data;
  assert.equal((await call("POST", `/admin/orders/${o3!.id}/review`, { token: admin, body: { action: "vip" } })).status, 200);
});

test("對帳：依收款人與收款方式小計、批次標記已對帳、範圍同審核權限、可匯出含小計的 CSV", async () => {
  const { call, raw, login } = setup();
  const [admin, desk, pres, taipei, taichung, outsider] = await Promise.all(["demo-admin", "demo-desk", "demo-president", "demo-student", "demo-silver", "demo-outsider"].map(login));
  await withGroup(call, admin, desk);
  await Promise.all([admin, pres].map((t) => call("GET", "/me", { token: t })));
  const [a] = (await call<Order[]>("POST", "/orders", { token: taipei, body: { courseIds: ["share"] } })).data;
  const [b] = (await call<Order[]>("POST", "/orders", { token: taichung, body: { courseIds: ["share"] } })).data;
  const [c] = (await call<Order[]>("POST", "/orders", { token: outsider, body: { courseIds: ["share"] } })).data;
  await call("POST", `/orders/${a!.id}/payments`, { token: taipei, body: { method: "transfer", last5: "54321", paidAt: "2026-12-05T10:00:00+08:00", amountTwd: 680 } });
  await call("POST", `/admin/orders/${a!.id}/review`, { token: desk, body: { action: "paid" } });
  await call("POST", `/admin/orders/${b!.id}/review`, { token: admin, body: { action: "paid", payMethod: "cash", paidTwd: 680, collector: "台中王姐" } });
  await call("POST", `/admin/orders/${c!.id}/review`, { token: admin, body: { action: "vip" } });

  const all = (await call<ReconcileReport>("GET", "/admin/reconcile", { token: admin })).data;
  assert.deepEqual(all.rows.map((r) => r.id).sort(), [a!.id, b!.id].sort(), "VIP 免繳費不列入對帳");
  assert.deepEqual(all.total, { key: "合計", count: 2, amount: 1360, open: 2, openAmount: 1360 });
  assert.deepEqual(all.byCollector.map((x) => [x.key, x.amount]).sort(), [
    ["台中王姐", 680],
    ["測試窗口", 680],
  ]);
  assert.deepEqual(all.byMethod.map((x) => x.key).sort(), ["現金", "轉帳"]);
  assert.match(all.rows.find((r) => r.id === a!.id)!.report, /網銀轉帳｜NT\$680｜末五碼 54321/);
  // 會長只看得到自己中心（台北）
  assert.deepEqual((await call<ReconcileReport>("GET", "/admin/reconcile", { token: pres })).data.rows.map((r) => r.id), [a!.id]);
  assert.equal((await call("GET", "/admin/reconcile", { token: taipei })).status, 403);
  // 批次標記：會長勾了台中那筆也改不到
  assert.deepEqual((await call("POST", "/admin/reconcile", { token: pres, body: { ids: [a!.id, b!.id] } })).data, { changed: 1 });
  const after = (await call<ReconcileReport>("GET", "/admin/reconcile?state=open", { token: admin })).data;
  assert.deepEqual(after.rows.map((r) => r.id), [b!.id], "未對帳只剩台中那筆");
  assert.equal((await call<ReconcileReport>("GET", "/admin/reconcile?state=done", { token: admin })).data.total.count, 1);
  assert.deepEqual((await call("POST", "/admin/reconcile", { token: admin, body: { ids: [a!.id], done: false } })).data, { changed: 1 }, "可以取消對帳");
  // 期間外查不到
  assert.equal((await call<ReconcileReport>("GET", "/admin/reconcile?from=2000-01-01&to=2000-01-31", { token: admin })).data.rows.length, 0);
  const csv = await (await raw("GET", "/admin/reconcile.csv", { token: admin })).text();
  assert.match(csv, /收款人小計,筆數,實收合計/);
  assert.match(csv, /測試窗口,1,680,1,680/);
});

test("未繳費提醒：依全站頻率每天一則（同一筆只留一則、重新標未讀），回報繳費後停止；10 點前不發；可關閉、有次數上限", async () => {
  const { call, login, env } = setup();
  const [admin, taipei, taichung] = await Promise.all(["demo-admin", "demo-student", "demo-silver"].map(login));
  const [a] = (await call<Order[]>("POST", "/orders", { token: taipei, body: { courseIds: ["share"] } })).data;
  const [b] = (await call<Order[]>("POST", "/orders", { token: taichung, body: { courseIds: ["share"] } })).data;
  const day = 86400000;
  // 從「後天」開始算，避免測試剛好在深夜執行時，報名到第一次提醒不滿 20 小時。
  const at = (dayOffset: number, twHour: number) => Date.parse(new Date(Date.now() + dayOffset * day).toISOString().slice(0, 10) + `T${String(twHour).padStart(2, "0")}:00:00+08:00`);
  assert.equal(await payReminders(env, at(2, 8)), 0, "早上 10 點前不發");
  assert.equal(await payReminders(env, at(2, 11)), 2);
  assert.equal(await payReminders(env, at(2, 15)), 0, "同一天不重複");
  const notes = (await call<Notice[]>("GET", "/notifications", { token: taipei })).data.filter((n) => n.type === "pay_remind");
  assert.equal(notes.length, 1);
  assert.equal(notes[0]!.title, "提醒：還沒完成繳費");
  assert.equal(notes[0]!.group, "order");
  // 台北學員回報繳費 → 不再提醒；台中隔天再提醒一次（仍只有一則、次數 2、重新標未讀）
  await call("POST", `/notifications/${notes[0]!.id}/read`, { token: taipei });
  await call("POST", `/orders/${a!.id}/payments`, { token: taipei, body: { method: "cash", amountTwd: 680 } });
  assert.equal(await payReminders(env, at(3, 11)), 1);
  const bNotes = (await call<Notice[]>("GET", "/notifications", { token: taichung })).data.filter((n) => n.type === "pay_remind");
  assert.deepEqual([bNotes.length, bNotes[0]!.count, bNotes[0]!.read], [1, 2, false]);
  // 超級管理員改成每 3 天、最多 3 次
  await call("PUT", "/admin/ui-config", { token: admin, body: { app: { payRemindDays: 3, payRemindMax: 3 } } });
  assert.equal(await payReminders(env, at(4, 11)), 0, "改成每 3 天後，隔天不提醒");
  assert.equal(await payReminders(env, at(6, 11)), 1);
  assert.equal(await payReminders(env, at(10, 11)), 0, "已達 3 次上限");
  assert.equal((await env.DB.prepare("SELECT remind_count FROM orders WHERE id = ?").bind(b!.id).first<{ remind_count: number }>())?.remind_count, 3);
  // 不限次數；但課程活動日期過了就不再提醒
  await call("PUT", "/admin/ui-config", { token: admin, body: { app: { payRemindDays: 1, payRemindMax: 0 } } });
  await env.DB.prepare("UPDATE courses SET event_start = '2000-01-01T10:00:00+08:00' WHERE id = 'share'").run();
  assert.equal(await payReminders(env, at(12, 11)), 0, "活動已經過了");
  await env.DB.prepare("UPDATE courses SET event_start = NULL WHERE id = 'share'").run();
  assert.equal(await payReminders(env, at(12, 11)), 1, "不限次數");
  // 關閉
  await call("PUT", "/admin/ui-config", { token: admin, body: { app: { payRemindDays: 0 } } });
  assert.equal(await payReminders(env, at(20, 11)), 0);
});
