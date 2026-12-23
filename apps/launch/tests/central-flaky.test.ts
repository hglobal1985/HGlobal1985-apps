import assert from "node:assert/strict";
import { createSign, generateKeyPairSync } from "node:crypto";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { setCentralFetch } from "../src/central.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 杜杜龍 2026-12-23：是超級管理員，課程頁卻跳出「需要課程管理權限」——會員中心偶爾一瞬間回 500，被當成「沒有任何職務」。
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", use: "sig", alg: "RS256" };
const ISS = "https://id.hglobal1985.com";
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
const token = (sub: string) => {
  const p = `${b64({ alg: "RS256", typ: "at+jwt", kid: "k1" })}.${b64({ iss: ISS, aud: ISS, app_id: "learn", sub, exp: Math.floor(Date.now() / 1000) + 3600 })}`;
  return `${p}.${createSign("RSA-SHA256").update(p).sign(privateKey).toString("base64url")}`;
};

/** fail＝接下來幾次「問職務」要回 500。 */
function central(roles: Record<string, string[]>) {
  const st = { fail: 0, asked: 0, writes: 0 };
  const fetcher = async (url: string, init?: RequestInit) => {
    const path = url.replace(ISS, "");
    const ok = (b: unknown, status = 200) => Response.json(b, { status });
    if (path === "/oauth/jwks") return ok({ keys: [jwk] });
    if (path === "/v1/eligibility/context") {
      st.asked++;
      if (st.fail > 0) return st.fail--, ok({ error: "x" }, 500);
      const sub = JSON.parse(Buffer.from(String((init?.headers as Record<string, string>).authorization).split(".")[1]!, "base64url").toString()).sub as string;
      return ok({ member_id: sub, roles: (roles[sub] ?? []).map((role) => ({ role })), hglobal_verified: true, center: null });
    }
    if ((init?.method ?? "GET") !== "GET") return st.writes++, ok({}, 500);
    return ok({}, 404);
  };
  const reset = () => setCentralFetch(fetcher); // 順便清掉記憶體裡記住的職務（＝換了一台伺服器）
  reset();
  return { st, reset };
}
const setup = async () => {
  const db = createTestDb();
  const env: Env = { DB: db };
  await db.prepare("INSERT INTO courses (id, title, status) VALUES ('c9', '營之有道', 'published')").run();
  await db.prepare("INSERT INTO lessons (id, course_id, position, title, duration_minutes, media_type, kind) VALUES ('l1', 'c9', 1, '一', 1, 'demo', 'material'), ('l2', 'c9', 2, '二', 1, 'demo', 'material')").run();
  const call = async (method: string, path: string, sub: string, body?: unknown) => {
    const r = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { authorization: `Bearer ${token(sub)}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }), env);
    return { status: r.status, data: (await r.json()) as { error?: { code: string; message: string }; member?: { role: string } }, wait: r.headers.get("retry-after") };
  };
  const order = (sub: string) => call("POST", "/admin/courses/c9/lessons/order?lite=1", sub, { ids: ["l2", "l1"] });
  return { db, call, order };
};

test("會員中心一瞬間回 500：自動再問一次，管理員照常可以排序，不會出現「需要課程管理權限」", async () => {
  const { st } = central({ m_boss: ["super_admin"] });
  const { order } = await setup();
  st.fail = 1;
  const r = await order("m_boss");
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(st.asked, 2);
  setCentralFetch(fetch);
});

test("會員中心連續沒回答：畫面沿用 5 分鐘內問到的職務；管理動作一定要現在問得到，問不到就請他稍後再試，不可以說沒有權限", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const { st, reset } = central({ m_boss: ["super_admin"], m_sec: ["secretary"] });
  const { call, order } = await setup();
  const role = async () => (await call("GET", "/me", "m_boss")).data.member?.role;
  const busy = async (sub: string) => {
    const r = await order(sub);
    assert.deepEqual([r.status, r.data.error!.code, r.wait], [503, "identity_busy", "2"], "不確定就請他稍後再試");
    assert.doesNotMatch(r.data.error!.message, /權限|登入/);
  };
  assert.equal(await role(), "admin");
  st.fail = 999;
  assert.equal((await order("m_boss")).status, 200, "1 分鐘內剛問到過，算數");
  t.mock.timers.tick(90_000);
  assert.equal(await role(), "admin", "管理按鈕不可以消失");
  await busy("m_boss");
  await busy("m_sec"); // 從沒問到過
  t.mock.timers.tick(300_000);
  const late = await call("GET", "/me", "m_boss");
  assert.notEqual(late.data.member?.role, "student", "超過 5 分鐘也不可以把他降成一般會員");
  reset(); // 換了一台伺服器：什麼都不記得
  await busy("m_boss");
  assert.equal((await call("GET", "/me", "m_boss")).status, 503, "完全不知道他是誰：請前台保留原本的畫面、稍後再問");
  // 會員中心恢復：馬上正常（「不知道」沒有被存起來）
  st.fail = 0;
  assert.equal((await order("m_sec")).status, 200);
  assert.equal(await role(), "admin");
  setCentralFetch(fetch);
});

test("會員中心說短期憑證無效（401）：請 App 換一張再來，不可以悄悄當成訪客", async () => {
  central({});
  const { call, order } = await setup();
  setCentralFetch(async (url) => (String(url).endsWith("/oauth/jwks") ? Response.json({ keys: [jwk] }) : new Response("{}", { status: 401 })));
  for (const r of [await call("GET", "/me", "m_boss"), await call("GET", "/courses", "m_boss"), await order("m_boss")]) assert.deepEqual([r.status, r.data.error?.code], [401, "unauthenticated"]);
  setCentralFetch(fetch);
});

test("真的沒有權限的人照樣擋下；會改資料的請求失敗不會重送", async () => {
  const { st } = central({});
  const { order, db } = await setup();
  const r = await order("m_nobody");
  assert.deepEqual([r.status, r.data.error!.code], [403, "forbidden"]);
  const { callCentral } = await import("../src/central-base.ts");
  st.writes = 0;
  assert.equal((await callCentral("t", "/v1/me/profile", { method: "PUT", body: "{}" }))!.status, 500);
  assert.equal(st.writes, 1);
  assert.equal((await callCentral("t", "/v1/eligibility/check-batch", { method: "POST", body: "{}" }))!.status, 500);
  assert.equal(st.writes, 4, "只是查詢的 POST 會再問，最多三次");
  assert.ok(db);
  setCentralFetch(fetch);
});
