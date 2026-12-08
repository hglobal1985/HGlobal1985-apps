import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { Env } from "../src/d1.ts";
import { cleanRemind, scheduleReminders } from "../src/schedule-reminders.ts";
import { createTestDb } from "./sqlite-d1.ts";

test("課表上傳提醒：設定只有超管與秘書能改、只提醒還沒上傳的中心管理員、排程依日期只發一次", async () => {
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on" };
  const call = async <T = Record<string, unknown>,>(method: string, path: string, token?: string, body?: unknown) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    const text = await res.text();
    return { status: res.status, data: (text.startsWith("{") || text.startsWith("[") ? JSON.parse(text) : text) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", undefined, { sub })).data.token;
  const [admin, pres] = await Promise.all([login("demo-admin"), login("demo-president")]);
  await call("GET", "/me", pres); // 登入時記下他是台北中心的管理員
  await env.DB.prepare("INSERT INTO central_snapshots (key, value) VALUES ('centers', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(["台北中心", "中山中心"])).run();

  assert.equal((await call("GET", "/admin/schedule-reminder", pres)).status, 403, "會長不能改設定");
  type R = { settings: { on: boolean; startDay: number }; preview: { ym: string; centers: { label: string; staff: number }[] } };
  const got = (await call<R>("GET", "/admin/schedule-reminder?ym=2026-12", admin)).data;
  assert.equal(got.settings.on, false, "預設關閉");
  assert.deepEqual(got.preview.centers, [{ label: "台北中心", staff: 1 }, { label: "中山中心", staff: 0 }]);
  assert.deepEqual(cleanRemind({ on: true, startDay: 40, everyDays: -2, hour: 3, target: "x" }), { on: true, target: "this", startDay: 28, everyDays: 0, hour: 8 });

  // 立即提醒一次
  const sent = (await call<{ centers: number; people: number }>("POST", "/admin/schedule-reminder/send", admin, { ym: "2026-12" })).data;
  assert.deepEqual([sent.centers, sent.people], [1, 1]);
  const mine = async () => (await call<{ title: string }[]>("GET", "/notifications", pres)).data.filter((n) => n.title.includes("課表"));
  assert.equal((await mine()).length, 1);
  assert.match((await mine())[0]!.title, /台北中心.*2026 年 12 月課表/);
  await call("POST", "/admin/schedule-reminder/send", admin, { ym: "2026-12" });
  assert.equal((await mine()).length, 1, "同一個月只留一則，再提醒是更新它");
  // 上傳了就不再提醒
  await env.DB.prepare("INSERT INTO center_schedules (center_key, center_label, ym, image_key, edited_by) VALUES ('台北中心', '台北中心', '2026-12', 'k', 'x')").run();
  assert.equal((await call<{ people: number }>("POST", "/admin/schedule-reminder/send", admin, { ym: "2026-12" })).data.people, 0);

  // 排程：開啟、每月 1 號起每 3 天，台灣 10 點後；1/1、1/4 發，1/2 不發；同一天只發一次
  assert.equal((await call("PUT", "/admin/schedule-reminder", admin, { on: true, target: "this", startDay: 1, everyDays: 3, hour: 10 })).status, 200);
  const tw = (d: string) => Date.parse(`${d}+08:00`);
  assert.equal(await scheduleReminders(env, tw("2027-01-01T09:00:00")), 0, "還沒到 10 點");
  assert.equal(await scheduleReminders(env, tw("2027-01-01T10:05:00")), 1);
  assert.equal(await scheduleReminders(env, tw("2027-01-01T11:05:00")), 0, "同一天只發一次");
  assert.equal(await scheduleReminders(env, tw("2027-01-02T10:05:00")), 0);
  assert.equal(await scheduleReminders(env, tw("2027-01-04T10:05:00")), 1);
  await call("PUT", "/admin/schedule-reminder", admin, { on: false });
  assert.equal(await scheduleReminders(env, tw("2027-01-07T10:05:00")), 0, "關閉就不發");
});
