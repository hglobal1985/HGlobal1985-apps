import assert from "node:assert/strict";
import { cleanClickPath } from "../src/core/invite.ts";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { claimInvite } from "../src/core/invite.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 杜杜龍 2026-12-15：邀請連結（?r=國碼+會員編號）自動綁定介紹人。
test("邀請碼：訪客記裝置、查邀請人（第一個算數、自己不算）、認領只通知一次", async () => {
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on" };
  const call = async <T = unknown>(method: string, path: string, opts: { token?: string; cookie?: string; body?: unknown } = {}) => {
    const res = await handleApi(
      new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}), ...(opts.cookie ? { cookie: opts.cookie } : {}) }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }),
      env,
    );
    return { status: res.status, cookie: res.headers.get("set-cookie"), data: (await res.json()) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", { body: { sub } })).data.token;
  const student = await login("demo-student");

  // 不記錄對方的裝置（杜杜龍 2026-12-17 永久撤銷）：任何情況都不發 cookie、裝置對照表已刪除。
  assert.equal((await call<{ ok: boolean }>("POST", "/invite/visit", { body: { code: "abc" } })).data.ok, false);
  const guest = await call<{ ok: boolean }>("POST", "/invite/visit", { body: { code: "TW9475831", path: "/x" } });
  assert.equal(guest.cookie, null, "不發裝置代號 cookie");
  assert.equal((await call<{ ok: boolean }>("POST", "/invite/visit", { token: student, body: { code: "TW9475831" } })).cookie, null);
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'invite_devices'").first<{ n: number }>())?.n, 0, "裝置對照表已永久刪除");

  await env.DB.prepare("INSERT INTO member_profiles (sub, name) VALUES ('inviter-a', '王小明'), ('inviter-b', '李大華')").run();
  type Ref = { referrer: { code: string; name: string; fields: { system: string; center: string; plat: string; diam: string } } | null };
  // 沒帶邀請碼：查不到；訪客不能查。
  assert.equal((await call<Ref>("POST", "/me/invite-start", { token: student, body: {} })).data.referrer, null);
  assert.equal((await call("POST", "/me/invite-start", { body: {} })).status, 401);
  // 用邀請連結註冊：記一筆並通知邀請人甲（只一次）；之後打開基本資料帶入甲，別人的邀請不會蓋掉。
  assert.equal(await claimInvite(env.DB, env, "demo-student", "小學員", "inviter-a"), true);
  const n = await env.DB.prepare("SELECT COUNT(*) AS n, MAX(body) AS body, MAX(link) AS link FROM notifications WHERE recipient_sub = 'inviter-a' AND type = 'invite'").first<{ n: number; body: string; link: string }>();
  assert.equal(n?.n, 1);
  assert.match(n?.body ?? "", /透過你的邀請連結註冊寰宇行動大學/);
  assert.equal(n?.link, "/invite");
  assert.equal((await call<Ref>("POST", "/me/invite-start", { token: student, body: {} })).data.referrer?.name, "王小明");
  assert.equal(await claimInvite(env.DB, env, "demo-student", "小學員", "inviter-b"), false);
  assert.equal(await claimInvite(env.DB, env, "inviter-a", "王小明", "inviter-a"), false);
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS n FROM notifications WHERE recipient_sub = 'inviter-a' AND type = 'invite'").first<{ n: number }>())?.n, 1);
  // 填好基本資料後（done_at）不再自動帶入。
  await env.DB.prepare("UPDATE invite_claims SET done_at = '2026-12-15T00:00:00Z' WHERE member_sub = 'demo-student'").run();
  assert.equal((await call<Ref>("POST", "/me/invite-start", { token: student, body: {} })).data.referrer, null);

  // 邀請註冊頁：點擊次數、不同裝置、註冊人數、完成人數與名單。
  await env.DB.prepare("INSERT INTO invite_clicks (inviter_sub, device_id) VALUES ('demo-student', 'd1'), ('demo-student', 'd1'), ('demo-student', 'd2')").run();
  await env.DB.prepare("INSERT INTO invite_claims (member_sub, inviter_sub) VALUES ('inviter-b', 'demo-student')").run();
  const st = await call<{ clicks: number; devices: number; joined: number; done: number; people: { name: string; doneAt: string | null }[] }>("GET", "/me/invites", { token: student });
  assert.equal(st.data.clicks, 3);
  assert.equal(st.data.joined, 1);
  assert.equal(st.data.done, 0);
  assert.equal(st.data.people[0]?.name, "李大華");
  // 逐連結統計（杜杜龍 2026-12-17）：同一個網址合併，三種身份與訪客分開數；舊紀錄（沒有網址）算訪客。
  await env.DB.prepare("INSERT INTO invite_clicks (inviter_sub, device_id, path, title, identity) VALUES ('demo-student', 'd3', '/TW1/2026-67k', '影片', 'amway'), ('demo-student', 'd4', '/TW1/2026-67k', '影片', 'newcomer'), ('demo-student', 'd5', '/TW1/2026-67k', '影片', 'non'), ('demo-student', 'd6', '/TW1/2026-67k', '影片', 'guest')").run();
  const ls = (await call<{ links: { path: string; title: string; clicks: number; amway: number; newcomer: number; non: number; guest: number }[] }>("GET", "/me/invites", { token: student })).data.links;
  const one = ls.find((l) => l.path === "/TW1/2026-67k")!;
  assert.deepEqual({ title: one.title, clicks: one.clicks, amway: one.amway, newcomer: one.newcomer, non: one.non, guest: one.guest }, { title: "影片", clicks: 4, amway: 1, newcomer: 1, non: 1, guest: 1 });
  assert.equal(ls.find((l) => l.path === "")?.guest, 3);
  assert.equal(cleanClickPath("/TW1/2026-67k?t=abc&r=TW1&b=2"), "/TW1/2026-67k?b=2");
  assert.equal(cleanClickPath("//evil.example/x"), "");
  // 歡迎頁：邀請碼格式不對回空。
  assert.equal((await call<{ name: null }>("GET", "/invite/info?code=xx")).data.name, null);
});
