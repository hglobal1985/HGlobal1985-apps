import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { setCentralFetch } from "../src/central.ts";
import type { NotificationSettings, Order, UiConfig } from "../src/contract.ts";
import { DEFAULT_EMAIL_MODES } from "../src/contract.ts";
import { notifyMerged } from "../src/core/base.ts";
import type { Env } from "../src/d1.ts";
import { dailyDigest, digestMail, pushWindow, quietWindow } from "../src/notice-delivery.ts";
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

test("夜間勿擾：勿擾時段不推；結束後同一人兩則以上合併成一則補推，只有一則照原樣", async () => {
  const { env } = setup();
  const db = env.DB;
  const d = "2026-12-10";
  const add = (sub: string, title: string, at: number) =>
    db.prepare("INSERT INTO notifications (id, recipient_sub, type, title, body, link, pushed, created_at) VALUES (?, ?, 'course_update', ?, '', '/x', 0, ?)").bind(crypto.randomUUID(), sub, title, new Date(at).toISOString()).run();
  await add("demo-student", "A 課有新教材", tw("2026-12-09", 23));
  await add("demo-student", "B 課有新章節", tw(d, 1));
  await add("demo-student", "C 課有新教材", tw(d, 6));
  await add("demo-silver", "D 課有新教材", tw(d, 2));
  assert.equal(await pushWindow(db, tw(d, 3)), null, "勿擾時段不推");
  const since = await pushWindow(db, tw(d, 8, 10));
  assert.ok(since !== null && since <= tw("2026-12-09", 22), "補推夜裡的");
  const rows = (await db.prepare("SELECT recipient_sub, type, title, pushed FROM notifications ORDER BY created_at").all<{ recipient_sub: string; type: string; title: string; pushed: number }>()).results;
  assert.deepEqual(rows.filter((r) => r.recipient_sub === "demo-student" && r.type !== "task").map((r) => r.pushed), [1, 1, 1], "原本的三則不再個別推");
  const sum = rows.find((r) => r.type === "task");
  assert.equal(sum?.title, "夜間有 3 則新通知");
  assert.equal(sum?.pushed, 0, "合併的那則待推播");
  assert.equal(rows.find((r) => r.recipient_sub === "demo-silver")?.pushed, 0, "只有一則就照原樣推");
  // 第二次執行不會再合併一次
  await pushWindow(db, tw(d, 8, 20));
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE type = 'task'").first<{ n: number }>())?.n, 1);
  // 白天：一般的 30 分鐘
  assert.equal(await pushWindow(db, tw(d, 14)), tw(d, 14) - 30 * 60_000);
});

test("Email 寄送方式由超級管理員設定：不寄的不寄、每日摘要的不立即寄；會員只有一個總開關", async () => {
  const { call, login, sent } = setup();
  fakeCentral(new Map([["demo-admin", "hq@example.com"], ["demo-outsider", "out@example.com"]]));
  const [admin, outsider, student] = await Promise.all(["demo-admin", "demo-outsider", "demo-student"].map(login));
  await Promise.all([admin, outsider].map((t) => call("GET", "/me", { token: t })));
  // 只有超級管理員能改；不認得的值用預設
  assert.equal((await call("PUT", "/admin/ui-config", { token: student, body: { app: { emailModes: { task: "off" } } } })).status, 403);
  const cfg = await call<UiConfig>("PUT", "/admin/ui-config", { token: admin, body: { app: { emailModes: { ...DEFAULT_EMAIL_MODES, task: "off", order: "digest", badge: "亂寫" } } } });
  assert.equal(cfg.data.app.emailModes.task, "off");
  assert.equal(cfg.data.app.emailModes.badge, DEFAULT_EMAIL_MODES.badge);
  const [o] = (await call<Order[]>("POST", "/orders", { token: outsider, body: { courseIds: ["share"] } })).data;
  assert.ok(o);
  assert.equal(sent.filter((m) => m.to === "hq@example.com").length, 0, "新的待辦設成不寄");
  assert.equal(sent.filter((m) => m.to === "out@example.com").length, 0, "報名結果設成每日摘要，不立即寄");
  await call("PUT", "/admin/ui-config", { token: admin, body: { app: { emailModes: { ...DEFAULT_EMAIL_MODES } } } });
  await call("POST", `/admin/orders/${o.id}/review`, { token: admin, body: { action: "paid", paidTwd: 0, payMethod: "cash" } });
  assert.ok(sent.some((m) => m.to === "out@example.com" && /課程已開通/.test(m.subject)), "立即寄");
  // 通知設定只剩總開關（舊的逐項開關不再回傳）
  const st = (await call<NotificationSettings>("GET", "/me/notification-settings", { token: outsider })).data;
  assert.equal(st.notifyEmail, true);
  assert.equal("emailKinds" in st, false);
});

test("每日摘要：08:30 以後才做；待辦摘要一天一則（推播）；每日摘要信只寄沒讀的、不重複寄", async () => {
  const { call, login, sent, env } = setup();
  const db = env.DB;
  fakeCentral(new Map([["demo-admin", "hq@example.com"], ["demo-student", "stu@example.com"]]));
  const [admin, outsider, student] = await Promise.all(["demo-admin", "demo-outsider", "demo-student"].map(login));
  await Promise.all([admin, outsider, student].map((t) => call("GET", "/me", { token: t })));
  await call("PUT", "/admin/ui-config", { token: admin, body: { app: { emailModes: { ...DEFAULT_EMAIL_MODES, task: "digest", course_update: "digest" } } } });
  await call("POST", "/orders", { token: outsider, body: { courseIds: ["share"] } });
  assert.equal(sent.length, 0, "待辦設成每日摘要，不立即寄");
  const add = (read: boolean, title: string) =>
    db.prepare("INSERT INTO notifications (id, recipient_sub, type, title, body, link, pushed, read_at) VALUES (?, 'demo-student', 'course_update', ?, '有新教材', '/course/x', 1, ?)").bind(crypto.randomUUID(), title, read ? new Date().toISOString() : null).run();
  await add(false, "A 課有新教材");
  await add(true, "B 課有新教材");
  const tomorrow = twDay(Date.now() + 24 * H);
  assert.deepEqual(await dailyDigest(env, tw(tomorrow, 8, 20)), { tasks: 0, mailed: 0 }, "還沒到 08:30");
  const r = await dailyDigest(env, tw(tomorrow, 8, 40));
  assert.equal(r.tasks, 1, "總部有一件待辦");
  const task = await db.prepare("SELECT title, body, pushed, emailed_at FROM notifications WHERE recipient_sub = 'demo-admin' AND group_key LIKE 'task-digest:%'").first<{ title: string; body: string; pushed: number; emailed_at: string | null }>();
  assert.equal(task?.title, "今天有 1 件待辦");
  assert.match(task?.body ?? "", /1 筆報名待審核/);
  assert.equal(task?.pushed, 0, "早上推播");
  const hq = sent.find((m) => m.to === "hq@example.com");
  assert.ok(hq && /每日摘要：1 件待辦/.test(hq.subject), "總部收到待辦摘要信");
  assert.doesNotMatch(hq!.text, /新的報名/, "個別的新待辦不逐則列出");
  const stu = sent.find((m) => m.to === "stu@example.com");
  assert.ok(stu && /每日摘要：1 則新通知/.test(stu.subject), "學員收到摘要信");
  assert.match(stu!.text, /A 課有新教材/);
  assert.doesNotMatch(stu!.text, /B 課有新教材/, "已讀的不寄");
  const n = sent.length;
  assert.deepEqual(await dailyDigest(env, tw(tomorrow, 8, 50)), { tasks: 0, mailed: 0 }, "同一天不重複");
  assert.equal(sent.length, n);
  // 關閉 Email 的人不寄
  await call("PUT", "/me/notification-settings", { token: student, body: { notifyEmail: false } });
  await add(false, "C 課有新教材");
  const later = twDay(Date.now() + 48 * H);
  await dailyDigest(env, tw(later, 8, 40));
  assert.equal(sent.filter((m) => m.to === "stu@example.com").length, 1);
});

test("每日摘要信內容：主旨、待辦、新通知、退訂說明；會員輸入的文字有跳脫", () => {
  const m = digestMail({ title: "今天有 2 件待辦", body: "2 筆報名待審核" }, [{ title: "<b>課</b>有新教材", body: "內容", link: "/course/x", cnt: 3 }]);
  assert.equal(m.subject, "每日摘要：2 件待辦、1 則新通知");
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
