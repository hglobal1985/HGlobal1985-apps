import assert from "node:assert/strict";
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

  // 格式不對、已登入：不記、不發 cookie。
  assert.equal((await call<{ ok: boolean }>("POST", "/invite/visit", { body: { code: "abc" } })).data.ok, false);
  const logged = await call<{ ok: boolean }>("POST", "/invite/visit", { token: student, body: { code: "TW9475831" } });
  assert.equal(logged.data.ok, false);
  assert.equal(logged.cookie, null);
  // 訪客、格式正確：發裝置代號 cookie（400 天、只有伺服器讀得到）；測試環境查不到會員中心，所以不記。
  const guest = await call<{ ok: boolean }>("POST", "/invite/visit", { body: { code: "TW9475831" } });
  assert.match(guest.cookie ?? "", /^hg_ivd=[A-Za-z0-9-]{20,60}; Path=\/; Max-Age=34560000; HttpOnly; Secure; SameSite=Lax$/);
  const cookie = guest.cookie!.split(";")[0]!;
  const device = cookie.split("=")[1]!;

  // 這台裝置已記下邀請人甲（第一個）；之後再記乙不會蓋掉。
  await env.DB.prepare("INSERT INTO member_profiles (sub, name) VALUES ('inviter-a', '王小明'), ('inviter-b', '李大華')").run();
  await env.DB.prepare("INSERT OR IGNORE INTO invite_devices (device_id, inviter_sub, code) VALUES (?, 'inviter-a', 'TW111111')").bind(device).run();
  await env.DB.prepare("INSERT OR IGNORE INTO invite_devices (device_id, inviter_sub, code) VALUES (?, 'inviter-b', 'TW222222')").bind(device).run();
  const ref = await call<{ referrer: { code: string; name: string } | null }>("GET", "/me/invite-referrer", { token: student, cookie });
  assert.deepEqual(ref.data.referrer, { code: "TW111111", name: "王小明" });
  // 沒有 cookie、也沒帶邀請碼：查不到。
  assert.equal((await call<{ referrer: null }>("GET", "/me/invite-referrer", { token: student })).data.referrer, null);
  // 訪客不能查。
  assert.equal((await call("GET", "/me/invite-referrer", { cookie })).status, 401);

  // 認領：記一筆、通知邀請人一次；再認領不重複通知；自己邀請自己不算。
  assert.equal(await claimInvite(env.DB, env, "demo-student", "小學員", "inviter-a"), true);
  assert.equal(await claimInvite(env.DB, env, "demo-student", "小學員", "inviter-b"), false);
  assert.equal(await claimInvite(env.DB, env, "inviter-a", "王小明", "inviter-a"), false);
  const n = await env.DB.prepare("SELECT COUNT(*) AS n, MAX(body) AS body FROM notifications WHERE recipient_sub = 'inviter-a' AND type = 'invite'").first<{ n: number; body: string }>();
  assert.equal(n?.n, 1);
  assert.match(n?.body ?? "", /透過你的邀請連結加入寰宇行動大學/);
  // 認領過的會員不再自動帶入。
  assert.equal((await call<{ referrer: null }>("GET", "/me/invite-referrer", { token: student, cookie })).data.referrer, null);
});
