import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { setCentralFetch } from "../src/central.ts";
import type { NotificationSettings, Order, UiConfig } from "../src/contract.ts";
import { DEFAULT_MAIL_MODES, DEFAULT_PUSH_MODES } from "../src/contract.ts";
import { notifyMerged } from "../src/core/base.ts";
import type { Env } from "../src/d1.ts";
import { quietWindow, reminderHour, ringNow } from "../src/core/ring.ts";
import { flushEmails } from "../src/email.ts";
import { dailyDigest, digestMail } from "../src/notice-delivery.ts";
import { createTestDb } from "./sqlite-d1.ts";

type Sent = { to: string; subject: string; text: string; html: string };
const H = 3600_000;
/** 台灣時間 day（YYYY-MM-DD）的 hh:mm，換成 UTC 毫秒。 */
const tw = (day: string, hh: number, mm = 0) => Date.parse(`${day}T00:00:00Z`) + hh * H + mm * 60_000 - 8 * H;
const twDay = (ms: number) => new Date(ms + 8 * H).toISOString().slice(0, 10);

function fakeCentral(emails: Map<string, string>) {
  setCentralFetch(async (url, init) => {
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    if (url.endsWith("/v1/service/token")) return Response.json({ access_token: "svc-token", token_type: "Bearer", expires_in: 300 });
    if (url.endsWith("/contacts/lookup")) return Response.json({ contacts: (body.member_ids as string[]).filter((i) => emails.has(i)).map((i) => ({ member_id: i, email: emails.get(i), email_verified: false })), not_found: [] });
    return new Response("{}", { status: 404 });
  });
}

function setup() {
  const sent: Sent[] = [];
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on", CENTRAL_SERVICE_SECRET: "svc-secret", EMAIL_FROM: "noreply@mail.example.test", EMAIL: { send: async (m) => void sent.push(m as unknown as Sent) } };
  const call = async <T = Record<string, unknown>,>(method: string, path: string, opts: { token?: string; body?: unknown } = {}) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", { body: { sub } })).data.token;
  return { call, login, sent, env };
}

test("夜間勿擾時段計算：22～8 點跨午夜、0～6 點、兩個一樣＝不啟用", () => {
  const d = "2026-12-10";
  assert.equal(quietWindow(tw(d, 23), 22, 8).quiet, true);
  assert.equal(quietWindow(tw(d, 3), 22, 8).quiet, true);
  assert.equal(quietWindow(tw(d, 7, 59), 22, 8).quiet, true);
  const morning = quietWindow(tw(d, 8, 5), 22, 8);
  assert.equal(morning.quiet, false);
  assert.deepEqual(morning.last, { start: tw("2026-12-09", 22), end: tw(d, 8) });
  assert.equal(quietWindow(tw(d, 21, 59), 22, 8).quiet, false);
  assert.equal(quietWindow(tw(d, 3), 0, 6).quiet, true);
  assert.deepEqual(quietWindow(tw(d, 7), 0, 6).last, { start: tw(d, 0), end: tw(d, 6) });
  assert.deepEqual(quietWindow(tw(d, 3), 8, 8), { quiet: false, last: null });
});

test("手機什麼時候可以響：重要的深夜才停、一般的晚上就停、不響的永遠不響；兩個時間一樣＝不限制", () => {
  const app = { pushModes: { ...DEFAULT_PUSH_MODES }, quietFrom: 20, quietTo: 8, nightFrom: 22 };
  const d = "2026-12-10";
  const can = (t: number, k: "order" | "course_new" | "badge") => ringNow(app, t).ok.includes(k);
  assert.deepEqual([can(tw(d, 14), "order"), can(tw(d, 14), "course_new"), can(tw(d, 14), "badge")], [true, true, false]);
  assert.deepEqual([can(tw(d, 21), "order"), can(tw(d, 21), "course_new")], [true, false], "晚上 9 點：重要的還會響");
  assert.deepEqual([can(tw(d, 23), "order"), can(tw(d, 23), "course_new")], [false, false], "深夜都不響");
  assert.deepEqual([can(tw(d, 8, 1), "order"), can(tw(d, 8, 1), "course_new")], [true, true], "早上恢復");
  assert.ok(ringNow(app, tw(d, 14)).never.includes("badge"));
  assert.ok(ringNow({ ...app, quietTo: 20 }, tw(d, 3)).ok.includes("course_new"), "不限制時段");
  // 開課提醒：深夜 22 點停 → 晚上 8 點發；如果設成 20 點就停 → 提早到 19 點，不會變成隔天早上才跳「明天開課」
  assert.equal(reminderHour(app), 20);
  assert.equal(reminderHour({ ...app, nightFrom: 20 }), 19);
});

test("重要通知信：10 分鐘內看過就不寄、好幾則合併成一封、一小時最多一封、設成不寄的不寄；會員可以全部關掉", async () => {
  const { call, login, sent, env } = setup();
  const db = env.DB;
  fakeCentral(new Map([["demo-outsider", "out@example.com"]]));
  const [admin, outsider, student] = await Promise.all(["demo-admin", "demo-outsider", "demo-student"].map(login));
  await call("GET", "/me", { token: outsider });
  // 只有超級管理員能改；不認得的值用預設
  assert.equal((await call("PUT", "/admin/ui-config", { token: student, body: { app: { mailModes: { task: "off" } } } })).status, 403);
  const cfg = await call<UiConfig>("PUT", "/admin/ui-config", { token: admin, body: { app: { mailModes: { ...DEFAULT_MAIL_MODES, task: "off", badge: "亂寫" }, pushModes: { ...DEFAULT_PUSH_MODES, course_new: "now", badge: "now" } } } });
  assert.equal(cfg.data.app.mailModes.task, "off");
  assert.equal(cfg.data.app.mailModes.badge, "off");
  assert.equal(cfg.data.app.pushModes.course_new, "now");
  assert.equal(cfg.data.app.pushModes.badge, "off", "固定不響的不能改");
  const now = Date.now();
  const add = (type: string, title: string, min: number, read = false) =>
    db.prepare("INSERT INTO notifications (id, recipient_sub, type, title, body, link, pushed, read_at, created_at) VALUES (?, 'demo-outsider', ?, ?, '內容', '/course/x', 1, ?, ?)").bind(crypto.randomUUID(), type, title, read ? "x" : null, new Date(now - min * 60_000).toISOString()).run();
  await add("order", "課程已開通", 1);
  assert.equal(await flushEmails(env, now), 0, "先等 10 分鐘");
  await add("order", "已經看過的", 1, true);
  await add("course_new", "新課程上架", 1);
  await add("apply", "獎銜申請已通過", 0);
  assert.equal(await flushEmails(env, now + 11 * 60_000), 1);
  assert.equal(sent.length, 1);
  assert.match(sent[0]!.subject, /另有 1 則通知/);
  assert.match(sent[0]!.text, /課程已開通[\s\S]*獎銜申請已通過|獎銜申請已通過[\s\S]*課程已開通/);
  assert.doesNotMatch(sent[0]!.text, /已經看過的|新課程上架/);
  // 一小時內又有新的：先不寄，滿一小時再寄
  await add("order", "需要補件", 0);
  assert.equal(await flushEmails(env, now + 30 * 60_000), 0, "一小時最多一封");
  assert.equal(await flushEmails(env, now + 75 * 60_000), 1);
  assert.equal(sent[1]!.subject, "需要補件");
  // 通知設定：總開關與每月學習報告各一個
  const st = (await call<NotificationSettings>("GET", "/me/notification-settings", { token: outsider })).data;
  assert.deepEqual([st.notifyEmail, st.monthly], [true, true]);
  await call("PUT", "/me/notification-settings", { token: outsider, body: { notifyEmail: false } });
  await add("order", "關掉之後的", 0);
  assert.equal(await flushEmails(env, now + 300 * 60_000), 0);
  assert.equal(sent.length, 2);
});

test("寄信服務暫時忙：不算寄過，之後再寄；信箱不存在就不再寄", async () => {
  const { sent, env } = setup();
  const db = env.DB;
  fakeCentral(new Map([["m1", "a@example.com"], ["m2", "b@example.com"]]));
  const now = Date.now();
  const add = (sub: string) => db.prepare("INSERT INTO notifications (id, recipient_sub, type, title, body, link, pushed, created_at) VALUES (?, ?, 'order', '課程已開通', '', '/x', 1, ?)").bind(crypto.randomUUID(), sub, new Date(now).toISOString()).run();
  await add("m1");
  await add("m2");
  const ok = env.EMAIL!.send;
  env.EMAIL!.send = async (m) => {
    throw Object.assign(new Error("x"), { code: m.to === "a@example.com" ? "E_DAILY_LIMIT_EXCEEDED" : "E_RECIPIENT_NOT_ALLOWED" });
  };
  assert.equal(await flushEmails(env, now + 11 * 60_000), 0);
  env.EMAIL!.send = ok;
  assert.equal(await flushEmails(env, now + 20 * 60_000), 0, "一小時後才再試");
  assert.equal(await flushEmails(env, now + 80 * 60_000), 1);
  assert.deepEqual(sent.map((m) => m.to), ["a@example.com"], "暫時忙的補寄、寄不到的不再寄");
});

test("待辦提醒：早上只提醒放超過一天的，三天內不重複；沒開手機通知的人隔天早上就提醒；看過或處理完就不寄信", async () => {
  const { call, login, sent, env } = setup();
  const db = env.DB;
  fakeCentral(new Map([["demo-admin", "hq@example.com"], ["demo-student", "stu@example.com"]]));
  const [admin, outsider, student] = await Promise.all(["demo-admin", "demo-outsider", "demo-student"].map(login));
  await Promise.all([admin, outsider, student].map((t) => call("GET", "/me", { token: t })));
  await call("PUT", "/admin/ui-config", { token: admin, body: { app: { mailModes: { ...DEFAULT_MAIL_MODES, task: "digest", course_update: "digest" } } } });
  await db.prepare("INSERT INTO push_subscriptions (endpoint, member_sub, p256dh, auth) VALUES ('https://p/1', 'demo-admin', 'x', 'y')").run();
  await call<Order[]>("POST", "/orders", { token: outsider, body: { courseIds: ["share"] } });
  const add = (read: boolean, title: string) =>
    db.prepare("INSERT INTO notifications (id, recipient_sub, type, title, body, link, pushed, read_at) VALUES (?, 'demo-student', 'course_update', ?, '有新教材', '/course/x', 1, ?)").bind(crypto.randomUUID(), title, read ? new Date().toISOString() : null).run();
  await add(false, "A 課有新教材");
  await add(true, "B 課有新教材");
  const tasks = async () => (await db.prepare("SELECT title, body, pushed FROM notifications WHERE recipient_sub = 'demo-admin' AND group_key LIKE 'task-digest:%' ORDER BY created_at").all<{ title: string; body: string; pushed: number }>()).results;
  const base = Date.now();
  await db.prepare("UPDATE orders SET created_at = ?").bind(new Date(base).toISOString()).run();
  const day = (n: number) => twDay(base + n * 24 * H);
  assert.deepEqual(await dailyDigest(env, tw(day(1), 8, 20)), { tasks: 0, mailed: 0 }, "還沒到 08:30");
  // 報名進來未滿一天（有開手機通知，當下已經響過）→ 不提醒
  await db.prepare("UPDATE orders SET created_at = ?").bind(new Date(tw(day(1), 8, 40) - 3 * H).toISOString()).run();
  const r1 = await dailyDigest(env, tw(day(1), 8, 40));
  assert.equal(r1.tasks, 0);
  assert.equal(r1.mailed, 1, "學員的每天一封");
  assert.match(sent[0]!.subject, /1 則新通知/);
  assert.match(sent[0]!.text, /A 課有新教材/);
  assert.doesNotMatch(sent[0]!.text, /B 課有新教材/, "已讀的不寄");
  // 隔天：放超過一天了 → 提醒一次
  const r2 = await dailyDigest(env, tw(day(2), 8, 40));
  assert.equal(r2.tasks, 1);
  assert.deepEqual((await tasks()).map((x) => [x.title, x.body, x.pushed]), [["有 1 件待辦等你處理", "1 筆報名待審核", 0]]);
  assert.ok(sent.some((m) => m.to === "hq@example.com" && /待辦/.test(m.subject)));
  assert.deepEqual(await dailyDigest(env, tw(day(2), 8, 50)), { tasks: 0, mailed: 0 }, "同一天不重複");
  assert.equal((await dailyDigest(env, tw(day(3), 8, 40))).tasks, 0, "同一件三天內不再提醒");
  assert.equal((await dailyDigest(env, tw(day(4), 8, 40))).tasks, 0);
  assert.equal((await dailyDigest(env, tw(day(5), 8, 40))).tasks, 1, "三天後還沒處理再提醒一次");
});

test("每日摘要信內容：主旨、待辦、新通知、退訂說明；會員輸入的文字有跳脫", () => {
  const m = digestMail({ title: "有 2 件待辦等你處理", body: "2 筆報名待審核" }, [{ title: "<b>課</b>有新教材", body: "內容", link: "/course/x", cnt: 3 }]);
  assert.equal(m.subject, "有 2 件待辦等你處理、1 則新通知");
  assert.match(m.html, /&lt;b&gt;課&lt;\/b&gt;/);
  assert.match(m.html, /（3 次）/);
  assert.match(m.text, /設定 → 通知設定/);
});

test("每日繳費提醒：更新同一則時重新推播、重新寄信；一般合併不重推", async () => {
  const db = createTestDb();
  await db.batch(notifyMerged(db, "demo-student", "pay_remind", "pay:o1", 60 * 24 * 365, "提醒", "第一次", "/orders/o1", false, true));
  await db.prepare("UPDATE notifications SET pushed = 1, emailed_at = 'x', read_at = 'y'").run();
  await db.batch(notifyMerged(db, "demo-student", "pay_remind", "pay:o1", 60 * 24 * 365, "提醒", "第二次", "/orders/o1", false, true));
  const r = await db.prepare("SELECT cnt, pushed, emailed_at, read_at, body FROM notifications").first<{ cnt: number; pushed: number; emailed_at: string | null; read_at: string | null; body: string }>();
  assert.deepEqual({ ...r }, { cnt: 2, pushed: 0, emailed_at: null, read_at: null, body: "第二次" });
  await db.batch(notifyMerged(db, "demo-student", "course_update", "course:c1", 360, "更新", "一", "/course/c1"));
  await db.prepare("UPDATE notifications SET pushed = 1 WHERE group_key = 'course:c1'").run();
  await db.batch(notifyMerged(db, "demo-student", "course_update", "course:c1", 360, "更新", "二", "/course/c1"));
  assert.equal((await db.prepare("SELECT pushed FROM notifications WHERE group_key = 'course:c1'").first<{ pushed: number }>())?.pushed, 1);
});
