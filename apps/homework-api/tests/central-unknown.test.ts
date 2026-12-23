/**
 * 會員中心沒有回答（5xx、429、逾時）＝「暫時不知道」：不可以當成沒有權限、不可以登出（串接指令 2026-12-23.1 三、32；杜杜龍 2026-12-23）。
 * 測試方法照串接指令：把會員中心的回應換成 500 與 429，超級管理員的管理按鈕不可以消失，也不可以出現「沒有權限」。
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { ownAmwayInfo, setCentralFetch } from "../src/central.ts";
import type { Env } from "../src/env.ts";
import { createTestDb, memR2 } from "./sqlite-d1.ts";

const b64url = (b: ArrayBuffer | Uint8Array) => Buffer.from(b instanceof Uint8Array ? b : new Uint8Array(b)).toString("base64url");
const enc = (x: unknown) => new TextEncoder().encode(typeof x === "string" ? x : JSON.stringify(x));

async function world() {
  const pair = (await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const jwk = { ...(await crypto.subtle.exportKey("jwk", pair.publicKey)), kid: "k1", use: "sig", alg: "RS256" };
  const state = { down: 0, jwks: true, calls: [] as string[] };
  setCentralFetch(async (url, init) => {
    const path = url.replace("https://id.hglobal1985.com", "").split("?")[0]!;
    state.calls.push(`${init?.method ?? "GET"} ${path}`);
    if (path === "/oauth/jwks") return state.jwks ? Response.json({ keys: [jwk] }) : new Response("{}", { status: 500 });
    if (state.down) return new Response("{}", { status: state.down, headers: state.down === 503 ? { "retry-after": "0" } : {} });
    const boss = String((init?.headers as Record<string, string>)?.authorization ?? "").includes(b64url(enc({ who: "boss" })).slice(0, 8));
    if (path === "/v1/apps/homework/handoff") return boss ? Response.json({ version: "x", up_to_date: true }) : new Response("{}", { status: 403 });
    if (path === "/v1/me/profile") return Response.json({ fields: { display_name: { value: "阿杜" }, member_number: { value: [{ country: "TW", number: "1234567" }] } } });
    if (path === "/v1/me/amway") return Response.json({ fields: { rank: { value: "Diamond" }, education_center: { value: "新竹" } } });
    if (path === "/v1/amway/field-definitions") return Response.json({ fields: [{ key: "rank", options: [{ value: "Diamond", label: "鑽石" }] }] });
    return new Response("{}", { status: 404 });
  });
  const token = async (sub: string, boss = false) => {
    const h = b64url(enc({ alg: "RS256", typ: "at+jwt", kid: "k1" }));
    // 內容最前面放記號，假的會員中心靠它認出誰是超級管理員
    const p = b64url(enc({ ...(boss ? { who: "boss" } : { sub }), sub, iss: "https://id.hglobal1985.com", aud: "https://id.hglobal1985.com", app_id: "homework", exp: Math.floor(Date.now() / 1000) + 600 }));
    return `${h}.${p}.${b64url(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", pair.privateKey, enc(`${h}.${p}`)))}`;
  };
  const env: Env = { DB: createTestDb(), FILES: memR2() };
  const call = async (t: string, method: string, path: string, body?: unknown) => {
    const bg: Promise<unknown>[] = [];
    const r = await handleApi(new Request("https://x/api" + path, { method, headers: { authorization: `Bearer ${t}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }), env, (p) => void bg.push(p));
    const data = (await r.json().catch(() => null)) as any;
    await Promise.allSettled(bg);
    return { status: r.status, data, unsure: r.headers.get("x-identity-unsure"), retryAfter: r.headers.get("retry-after") };
  };
  return { state, token, env, call };
}

for (const status of [500, 503, 429]) {
  test(`會員中心一直回 ${status}：超級管理員不會被說沒有權限，按鈕沿用、動作請稍後再試`, async (t) => {
    const w = await world();
    const boss = await w.token("m_boss", true);
    // 還沒問到過：畫面標「還不完整」，被擋的一律是「請稍後再試」
    w.state.down = status;
    const me0 = await w.call(boss, "GET", "/me");
    assert.equal(me0.status, 200);
    assert.equal(me0.data.unsure, true);
    assert.equal(me0.unsure, "2");
    const add0 = await w.call(boss, "POST", "/activities", { title: "課" });
    assert.equal(add0.status, 503);
    assert.equal(add0.retryAfter, "2");
    assert.doesNotMatch(add0.data.error.message, /權限|超級管理員|登入/);
    assert.equal((await w.call(boss, "GET", "/admin/backups")).status, 503);
    // 會員中心好了：立刻恢復（「不知道」沒有被存起來）；429 會先照規定暫停，換一張新憑證就是新的一次
    w.state.down = 0;
    const fresh = await w.token("m_boss", true);
    t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 61_000 });
    const add1 = await w.call(fresh, "POST", "/activities", { title: "課" });
    assert.equal(add1.status, 200);
    assert.equal((await w.call(fresh, "GET", "/me")).data.superAdmin, true);
    // 問到過之後又壞掉：畫面沿用 5 分鐘內的「是」，但真的要動手時仍要現在問得到
    w.state.down = status;
    t.mock.timers.tick(90_000);
    assert.equal((await w.call(fresh, "GET", "/me")).data.superAdmin, true);
    const add2 = await w.call(fresh, "POST", "/activities", { title: "課二" });
    assert.equal(add2.status, 503);
    assert.doesNotMatch(add2.data.error.message, /權限|超級管理員/);
  });
}

test("一般會員：會員中心忙碌時照樣看自己的作業；別人的作業不說「還沒加入」；明確的 403 才是沒有權限", async () => {
  const w = await world();
  const boss = await w.token("m_boss", true);
  const amy = await w.token("m_amy");
  const id = (await w.call(boss, "POST", "/activities", { title: "課" })).data.id;
  await w.call(boss, "PATCH", `/activities/${id}`, { status: "open" });
  assert.equal((await w.call(amy, "POST", "/activities", { title: "x" })).status, 403);
  await w.call(amy, "POST", "/join/1");
  const bob = await w.token("m_bob");
  w.state.down = 500;
  assert.equal((await w.call(amy, "GET", `/activities/${id}`)).status, 200);
  const other = await w.call(bob, "GET", `/activities/${id}`);
  assert.equal(other.status, 503);
  assert.doesNotMatch(other.data.error.message, /還沒加入|權限/);
});

test("公鑰暫時抓不到：請稍後再試，不可以回「請先登入」", async () => {
  const w = await world();
  w.state.jwks = false;
  const r = await w.call(await w.token("m_amy"), "GET", "/me");
  assert.equal(r.status, 503);
  assert.equal(r.data.error.code, "identity_busy");
});

test("減少重複詢問：打開「我的」只問一次基本資料、一次 Amway 資料；問不到不存、問到才存", async () => {
  const w = await world();
  const amy = await w.token("m_amy2");
  await w.call(amy, "GET", "/me");
  await w.call(amy, "GET", "/me");
  assert.equal(w.state.calls.filter((c) => c.endsWith("/v1/me/profile")).length, 1);
  assert.equal(w.state.calls.filter((c) => c.endsWith("/v1/me/amway")).length, 1);
  w.state.down = 500;
  assert.equal((await ownAmwayInfo("m_new", "tok-new")).unsure, true);
  w.state.down = 0;
  const ok = await ownAmwayInfo("m_new", "tok-new");
  assert.deepEqual([ok.unsure, ok.center, ok.memberNo], [false, "新竹", "TW1234567"]);
});

test("新增站內通知後的推播：每個請求各自一份，兩個人同時用不會拿到別人的", async () => {
  const { runInRequest } = await import("../../../packages/server-shared/src/request-scope.ts");
  const { onNotices, pushSoon } = await import("../src/core.ts");
  const got: string[] = [];
  const one = (name: string) => {
    const bg = () => undefined;
    onNotices(bg, () => void got.push(name));
    return runInRequest(bg, async () => {
      await new Promise((r) => setTimeout(r, name === "a" ? 20 : 5));
      pushSoon();
    });
  };
  await Promise.all([one("a"), one("b")]);
  assert.deepEqual(got.sort(), ["a", "b"]);
});
