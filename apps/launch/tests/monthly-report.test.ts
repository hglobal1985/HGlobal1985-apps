import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { setCentralFetch } from "../src/central.ts";
import type { MonthlyPreview, MonthlyStatus, NotificationSettings } from "../src/contract.ts";
import { notifyReviewResult } from "../src/core/base.ts";
import { monthlyBase, monthlyMail, monthlyMoment, monthlyPreview, monthlyReports, monthlyTick, monthRange, nextMonthlyAt, prevMonth } from "../src/core/monthly-report.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

type Sent = { to: string; subject: string; text: string; html: string; headers?: Record<string, string> };
const tw = (day: string, hh: number, mm = 0) => Date.parse(`${day}T00:00:00Z`) + (hh - 8) * 3600_000 + mm * 60_000;
const iso = (ms: number) => new Date(ms).toISOString();

/** 一門課、12 支影片、幾位會員；12 月的報告（隔年 1 月 1 日寄）。 */
async function setup() {
  const sent: Sent[] = [];
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on", CENTRAL_SERVICE_SECRET: "svc-secret", EMAIL_FROM: "noreply@mail.example.test", EMAIL: { send: async (m) => void sent.push(m as unknown as Sent) } };
  const db = env.DB;
  const emails = new Map<string, string>();
  setCentralFetch(async (url, init) => {
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    if (url.endsWith("/v1/service/token")) return Response.json({ access_token: "svc-token", token_type: "Bearer", expires_in: 300 });
    if (url.endsWith("/contacts/lookup")) return Response.json({ contacts: (body.member_ids as string[]).filter((i) => emails.has(i)).map((i) => ({ member_id: i, email: emails.get(i), email_verified: false })), not_found: [] });
    return new Response("{}", { status: 404 });
  });
  for (let c = 0; c < 6; c++) {
    await db.prepare("INSERT INTO courses (id, title, category, status, series, view_scope, is_public, zone, created_at) VALUES (?, ?, '其他', 'published', ?, 'all', 1, 'hglobal', ?)").bind(`c${c}`, `課程${c}`, c < 3 ? "健康講座" : "事業說明", iso(tw("2026-12-05", 9))).run();
    for (let l = 0; l < 4; l++) await db.prepare("INSERT INTO lessons (id, course_id, title, kind, media_type, media_ref, position, duration_minutes) VALUES (?, ?, ?, 'material', 'youtube', ?, ?, 10)").bind(`c${c}l${l}`, `c${c}`, `影片${c}-${l}`, `vid${c}${l}xxxxx`.slice(0, 11), l).run();
  }
  const member = async (sub: string, identity = "business") => {
    await db.prepare("INSERT OR IGNORE INTO member_contacts (member_sub) VALUES (?)").bind(sub).run();
    await db.prepare("INSERT OR REPLACE INTO member_hglobal (member_sub, identity) VALUES (?, ?)").bind(sub, identity).run().catch(() => undefined);
    emails.set(sub, `${sub}@example.com`);
  };
  const watch = (sub: string, lesson: string, ratio: number, at: number) => db.prepare("INSERT INTO lesson_watch (member_sub, lesson_id, course_id, ratio, updated_at) VALUES (?, ?, ?, ?, ?)").bind(sub, lesson, lesson.slice(0, 2), ratio, iso(at)).run();
  const call = async (method: string, path: string, opts: { token?: string; body?: unknown } = {}) => handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }), env);
  const login = async (sub: string) => ((await (await call("POST", "/auth/demo", { body: { sub } })).json()) as { token: string }).token;
  return { env, db, sent, emails, member, watch, call, login };
}

test("月份計算：台灣時間的第一天到下個月第一天、跨年、下一次寄送時間", () => {
  assert.equal(prevMonth("2026-01"), "2025-12");
  assert.deepEqual(monthRange("2026-12"), { from: "2026-11-30T16:00:00.000Z", to: "2026-12-31T16:00:00.000Z", firstDay: "2026-12-01", nextDay: "2027-01-01" });
  assert.deepEqual(monthlyMoment(tw("2027-01-01", 10), 1, 10), { at: tw("2027-01-01", 10), month: "2026-12" });
  assert.equal(nextMonthlyAt(tw("2026-12-23", 12), 1, 10), tw("2027-01-01", 10));
  assert.equal(nextMonthlyAt(tw("2026-12-23", 12), 25, 10), tw("2026-12-25", 10));
});

test("報告內容：只算那個月的、接著看、推薦不含看過的、一門課最多一支；沒來的人改成熱門介紹", async () => {
  const { env, member, watch } = await setup();
  await member("m1");
  await member("m2", "non_amway");
  await watch("m1", "c0l0", 1, tw("2026-12-10", 20));
  await watch("m1", "c0l1", 0.4, tw("2026-12-12", 20));
  await watch("m1", "c1l0", 1, tw("2026-11-10", 20)); // 上個月的不算
  await watch("m2", "c4l0", 1, tw("2026-11-20", 20));
  const base = await monthlyBase(env, "2026-12");
  const r = (await monthlyReports(env, base, ["m1", "m2"])).get("m1")!;
  assert.deepEqual([r.mine.lessons, r.mine.days, r.mine.minutes], [2, 2, 14]);
  assert.deepEqual([r.resume?.title, r.resume?.percent], ["影片0-1", 40]);
  assert.ok(r.picks.length > 0 && r.picks.length <= 3);
  const ids = [...r.picks, ...r.hot].map((x) => x.id);
  assert.ok(!ids.some((x) => ["c0l0", "c0l1", "c1l0"].includes(x)), "看過的、正在看的不推薦");
  assert.equal(new Set(ids).size, ids.length, "推薦和熱門不重複");
  assert.equal(new Set(r.picks.map((x) => x.id.slice(0, 2))).size, r.picks.length, "一門課最多一支");
  assert.equal(r.site.newLessons, null, "還沒滿一個月的新增數字不說");
  const mail = monthlyMail(r, "a".repeat(32));
  assert.match(mail.subject, /12 月學習報告：看了 2 支教材、學習 2 天/);
  assert.match(mail.html, /接著看/);
  assert.match(mail.html, /mail\/unsub\?t=a{32}/);
  assert.equal(mail.headers?.["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
  assert.doesNotMatch(mail.text, /undefined|NaN|null/);
  assert.doesNotMatch(mail.html, /undefined|NaN|null/);
  // 這個月都沒來：不說「你看了 0 支」
  const idle = monthlyMail(await monthlyPreview(env, "m2", "2026-12"), "");
  assert.doesNotMatch(idle.text, /(?<!\d)0 (天|支|分鐘)/);
  assert.match(idle.subject, /大家都在看/);
});

test("寄送：1 號 10 點起分批、一個月一封、關掉的和沒信箱的不寄；會員中心沒回答的之後補", async () => {
  const { env, db, sent, emails, member } = await setup();
  for (let i = 0; i < 25; i++) await member(`m${i}`);
  emails.delete("m3");
  await db.prepare("UPDATE member_contacts SET notify_email = 0 WHERE member_sub = 'm4'").run();
  await db.prepare("INSERT INTO mail_prefs (member_sub, monthly, token, updated_at) VALUES ('m5', 0, ?, '')").bind("b".repeat(32)).run();
  assert.equal(await monthlyTick(env, tw("2027-01-01", 9, 59)), 0, "還沒到時間");
  assert.equal(await monthlyTick(env, tw("2027-01-08", 10)), 0, "過了五天就不補寄");
  const a = await monthlyTick(env, tw("2027-01-01", 10));
  const b = await monthlyTick(env, tw("2027-01-01", 10, 1));
  assert.equal(a + b, 22, "25 人扣掉沒信箱、關掉的");
  assert.equal(await monthlyTick(env, tw("2027-01-01", 10, 2)), 0);
  assert.equal(new Set(sent.map((m) => m.to)).size, sent.length, "每人一封");
  assert.ok(!sent.some((m) => ["m3@", "m4@", "m5@"].some((x) => m.to.startsWith(x))));
  // 寄信服務忙 → 一小時後再試
  await db.prepare("DELETE FROM monthly_reports").run();
  sent.length = 0;
  const ok = env.EMAIL!.send;
  let tried = 0;
  env.EMAIL!.send = async () => {
    tried++;
    throw Object.assign(new Error("x"), { code: "E_RATE_LIMIT_EXCEEDED" });
  };
  await monthlyTick(env, tw("2027-01-01", 10));
  assert.equal(tried, 1, "知道寄信服務忙就不再一直試");
  env.EMAIL!.send = ok;
  const s = (await db.prepare("SELECT COUNT(*) AS n FROM monthly_reports WHERE state = 'wait' AND tries = 0").first<{ n: number }>())!.n;
  assert.ok(s > 0);
  await monthlyTick(env, tw("2027-01-01", 11, 1));
  await monthlyTick(env, tw("2027-01-01", 11, 2));
  assert.equal(sent.length, 22, "補寄完成");
});

test("取消與回來：開信裡的連結只顯示按鈕、按了才取消；一鍵退訂；從信裡回來有記錄、不能轉到外站", async () => {
  const { env, db, member, call, login } = await setup();
  await member("m1");
  const T = "c".repeat(32);
  await db.prepare("INSERT INTO mail_prefs (member_sub, monthly, token, updated_at) VALUES ('m1', 1, ?, '')").bind(T).run();
  await db.prepare("INSERT INTO monthly_reports (month, member_sub, state) VALUES ('2026-12', 'm1', 'sent')").run();
  const on = async () => (await db.prepare("SELECT monthly FROM mail_prefs WHERE member_sub = 'm1'").first<{ monthly: number }>())!.monthly;
  const g = await call("GET", `/mail/unsub?t=${T}`);
  assert.match(g.headers.get("content-type") ?? "", /text\/html/);
  assert.match(await g.text(), /取消每月學習報告/);
  assert.equal(await on(), 1, "信箱自動檢查連結時不可以被取消");
  assert.equal((await call("POST", `/mail/unsub?t=${T}`)).status, 200);
  assert.equal(await on(), 0);
  await call("POST", `/mail/unsub?t=${T}&on=1`);
  assert.equal(await on(), 1);
  assert.equal((await call("POST", `/mail/unsub?t=${"d".repeat(32)}`)).status, 404);
  const go = await call("GET", `/mail/go?t=${T}&m=2026-12&to=${encodeURIComponent("/course/c1?lesson=c1l0")}`);
  assert.deepEqual([go.status, go.headers.get("location")], [302, "/course/c1?lesson=c1l0"]);
  for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)"]) assert.equal((await call("GET", `/mail/go?t=${T}&m=2026-12&to=${encodeURIComponent(bad)}`)).headers.get("location"), "/");
  assert.ok((await db.prepare("SELECT back_at FROM monthly_reports WHERE member_sub = 'm1'").first<{ back_at: string | null }>())!.back_at);
  // 通知設定裡也能開關；後台看得到狀況與預覽，只有超級管理員
  const [admin, student] = await Promise.all(["demo-admin", "demo-student"].map(login));
  const st = (await (await call("PUT", "/me/notification-settings", { token: student, body: { monthly: false } })).json()) as NotificationSettings;
  assert.deepEqual([st.notifyEmail, st.monthly], [true, false]);
  assert.equal((await call("GET", "/admin/monthly-report", { token: student })).status, 403);
  const status = (await (await call("GET", "/admin/monthly-report", { token: admin })).json()) as MonthlyStatus;
  assert.deepEqual([status.month, status.sent, status.back, status.off], ["2026-12", 1, 1, 1]);
  const pv = (await (await call("GET", "/admin/monthly-report/preview?who=con&month=2026-12", { token: admin })).json()) as MonthlyPreview;
  assert.match(pv.html, /為你推薦/);
  assert.equal((await call("GET", "/admin/notice-health", { token: admin })).status, 200);
  assert.equal((await call("GET", "/admin/notice-health", { token: student })).status, 403);
});

test("新增教材自動記下時間（分隔標題不算）；申請結果 12 小時內合併成一則、不重複提醒", async () => {
  const { db } = await setup();
  await db.prepare("DELETE FROM lesson_added").run();
  await db.prepare("INSERT INTO lessons (id, course_id, title, kind, media_type, position) VALUES ('x1', 'c0', '新的', 'material', 'youtube', 9), ('x2', 'c0', '章節', 'section', 'demo', 10)").run();
  assert.deepEqual((await db.prepare("SELECT lesson_id AS id FROM lesson_added").all<{ id: string }>()).results.map((x) => x.id), ["x1"]);
  await notifyReviewResult(db, "m1", "獎銜");
  await db.prepare("UPDATE notifications SET pushed = 1, emailed_at = 'x' WHERE recipient_sub = 'm1'").run();
  await notifyReviewResult(db, "m1", "中心");
  await notifyReviewResult(db, "m1", "獎銜");
  const rows = (await db.prepare("SELECT title, pushed, emailed_at FROM notifications WHERE recipient_sub = 'm1'").all<{ title: string; pushed: number; emailed_at: string }>()).results;
  assert.deepEqual(rows.map((r) => ({ ...r })), [{ title: "你的獎銜、中心申請有結果了", pushed: 1, emailed_at: "x" }]);
});
