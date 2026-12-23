/** 會員中心沒有回答（5xx、429、逾時）＝「暫時不知道」，不可以當成沒有權限（串接指令 2026-12-23.1 三、32；杜杜龍 2026-12-23）。 */
import assert from "node:assert/strict";
import test from "node:test";
import { CentralBusy, isAdmin, isSuper, legalNameOf, setCentralFetch, TokenExpired } from "../src/central.ts";
import type { Env } from "../src/env.ts";
import { createTestDb } from "./sqlite-d1.ts";

const env = (): Env => ({ DB: createTestDb() });
const boss = { sub: "m_boss", token: "tok-boss" };
const isBoss = () => Response.json({ member_id: "m_boss", roles: [{ role: "super_admin" }] });

for (const status of [500, 502, 503, 429]) {
  test(`會員中心一直回 ${status}：不是「不是管理員」，而是「還不知道」`, async () => {
    setCentralFetch(async () => new Response("{}", { status }));
    await assert.rejects(isSuper(env(), boss), CentralBusy);
    await assert.rejects(isAdmin(env(), boss), CentralBusy);
    assert.equal(await legalNameOf(boss), undefined);
  });
}

test("一瞬間沒回答：自動再問就好，不影響使用", async () => {
  let n = 0;
  setCentralFetch(async () => (++n === 1 ? new Response("{}", { status: 503, headers: { "retry-after": "0" } }) : isBoss()));
  assert.equal(await isSuper(env(), boss), true);
  assert.equal(n, 2);
});

test("剛剛問到過「是」：畫面沿用，真的要執行管理動作時還是要問得到", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  let down = false;
  let n = 0;
  setCentralFetch(async () => (down ? (n++, new Response("{}", { status: 500 })) : isBoss()));
  const e = env();
  assert.equal(await isSuper(e, boss), true);
  t.mock.timers.tick(90_000);
  down = true; // 之後會員中心一直失敗
  assert.equal(await isSuper(e, boss, false), true);
  await assert.rejects(isSuper(e, boss, true), CentralBusy);
  t.mock.timers.tick(300_000);
  await assert.rejects(isSuper(e, boss, false), CentralBusy); // 超過 5 分鐘就不再沿用
  assert.ok(n > 0);
});

test("名單裡的管理員不受影響；明確的 403 才是「沒有權限」；401 要換憑證", async () => {
  const e = env();
  setCentralFetch(async () => new Response("{}", { status: 500 }));
  await e.DB.prepare("INSERT INTO admins (member_sub, name, added_at, added_by) VALUES ('m_a', '甲', 1, 'x')").bind().run();
  assert.equal(await isAdmin(e, { sub: "m_a", token: "t" }), true);
  setCentralFetch(async () => new Response("{}", { status: 403 }));
  assert.equal(await isSuper(e, { sub: "m_b", token: "t" }), false);
  setCentralFetch(async () => new Response("{}", { status: 401 }));
  await assert.rejects(isSuper(e, { sub: "m_b", token: "t2" }), TokenExpired);
});
