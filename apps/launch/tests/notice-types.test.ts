import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { logNoticeSend, notifyMerged } from "../src/api-core.ts";
import type { Notice, NoticeLogItem } from "../src/contract.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

function setup() {
  const db = createTestDb();
  const env: Env = { DB: db, DEMO_LOGIN: "on" };
  const call = async <T>(method: string, path: string, opts: { token?: string; body?: unknown } = {}) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const login = async (sub: string) => ((await call<{ token: string }>("POST", "/auth/demo", { body: { sub } })).data as { token: string }).token;
  return { db, call, login };
}

test("通知（杜杜龍 2026-12-06 重新規劃）：只列自己的；有新待辦的推播用通知不列；種類決定分類；合併過的改標題；每人各自已讀", async () => {
  const { db, call, login } = setup();
  const token = await login("demo-student");
  const put = (id: string, sub: string, type: string, title: string, cnt = 1, at = "2026-12-06T01:00:00Z") =>
    db.prepare("INSERT INTO notifications (id, recipient_sub, type, title, link, cnt, created_at) VALUES (?, ?, ?, ?, '/x', ?, ?)").bind(id, sub, type, title, cnt, at).run();
  await put("t", "demo-student", "task", "有新的報名待審核", 1, "2026-12-06T05:00:00Z");
  await put("b", "demo-student", "badge", "獲得學習徽章", 3, "2026-12-06T04:00:00Z");
  await put("u", "demo-student", "course_update", "信任對話力有新教材", 2, "2026-12-06T03:00:00Z");
  await put("o", "demo-student", "order", "繳費確認完成，課程已開通", 1, "2026-12-06T02:00:00Z");
  await put("z", "demo-student", "weird", "看不懂的種類", 1, "2026-12-06T01:00:00Z");
  await put("other", "someone-else", "order", "別人的", 1);
  const list = (await call<Notice[]>("GET", "/notifications", { token })).data;
  assert.deepEqual(
    list.map((n) => [n.id, n.type, n.group, n.title]),
    [
      ["b", "badge", "achievement", "獲得 3 枚學習徽章"],
      ["u", "course_update", "course", "信任對話力有新教材（共 2 次更新）"],
      ["o", "order", "order", "繳費確認完成，課程已開通"],
      ["z", "system", "other", "看不懂的種類"],
    ],
  );
  await call("POST", "/notifications/read-all", { token });
  assert.ok((await call<Notice[]>("GET", "/notifications", { token })).data.every((n) => n.read));
  assert.equal((await db.prepare("SELECT read_at FROM notifications WHERE id = 'other'").first<{ read_at: string | null }>())?.read_at, null, "別人的不受影響");
});

test("可合併的通知：同一人同一組 6 小時內合併成一則（次數＋1、重新未讀、不再推播）；超過時間或別人另起一則", async () => {
  const { db } = setup();
  await db.batch(notifyMerged(db, "a", "course_update", "course:c1", 360, "課A有新章節", "第一次", "/course/c1"));
  await db.prepare("UPDATE notifications SET read_at = '2026-12-06T00:00:00Z', pushed = 1").run();
  await db.batch(notifyMerged(db, "a", "course_update", "course:c1", 360, "課A有新教材", "第二次", "/course/c1"));
  await db.batch(notifyMerged(db, "b", "course_update", "course:c1", 360, "課A有新教材", "第二次", "/course/c1"));
  const rows = (await db.prepare("SELECT recipient_sub, title, body, cnt, read_at, pushed FROM notifications ORDER BY recipient_sub").all<{ recipient_sub: string; title: string; body: string; cnt: number; read_at: string | null; pushed: number }>()).results.map((r) => ({ ...r }));
  assert.deepEqual(rows, [
    { recipient_sub: "a", title: "課A有新教材", body: "第二次", cnt: 2, read_at: null, pushed: 1 },
    { recipient_sub: "b", title: "課A有新教材", body: "第二次", cnt: 1, read_at: null, pushed: 0 },
  ]);
  // 超過合併時間：另起一則。
  await db.prepare("UPDATE notifications SET created_at = '2020-01-01T00:00:00Z' WHERE recipient_sub = 'a'").run();
  await db.batch(notifyMerged(db, "a", "course_update", "course:c1", 360, "課A有新教材", "第三次", "/course/c1"));
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE recipient_sub = 'a'").first<{ n: number }>())?.n, 2);
  // 徽章：內容接在後面、不推播。
  await db.batch(notifyMerged(db, "c", "badge", "badge:2026-12-06", 1440, "獲得學習徽章", "🏅 甲", "/achievements", true));
  await db.batch(notifyMerged(db, "c", "badge", "badge:2026-12-06", 1440, "獲得學習徽章", "🏅 乙", "/achievements", true));
  assert.deepEqual({ ...(await db.prepare("SELECT body, cnt, pushed FROM notifications WHERE recipient_sub = 'c'").first()) }, { body: "🏅 甲、🏅 乙", cnt: 2, pushed: 1 });
});

test("發送紀錄：取代「已送出〇〇通知」；同一人同一標題 6 小時內合併；本人看自己的、超級管理員看全部", async () => {
  const { db, call, login } = setup();
  const [admin, student] = await Promise.all(["demo-admin", "demo-student"].map(login));
  await logNoticeSend(db, { sub: "demo-student", name: "學員" }, "新教材：課A", "/course/a", 3);
  await logNoticeSend(db, { sub: "demo-student", name: "學員" }, "新教材：課A", "/course/a", 5);
  await logNoticeSend(db, { sub: "demo-x", name: "別人" }, "新課程上架：課B", "/course/b", 9);
  const mine = (await call<NoticeLogItem[]>("GET", "/notice-log", { token: student })).data;
  assert.deepEqual(mine.map((r) => [r.title, r.sent, r.merged]), [["新教材：課A", 5, 1]]);
  assert.equal((await call<NoticeLogItem[]>("GET", "/notice-log", { token: admin })).data.length, 2);
  // 自己操作的不會再出現在自己的通知清單。
  assert.equal((await call<Notice[]>("GET", "/notifications", { token: student })).data.length, 0);
});
