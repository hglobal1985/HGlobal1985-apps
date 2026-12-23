import assert from "node:assert/strict";
import { generateKeyPairSync, createSign } from "node:crypto";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { setCentralFetch, forgetMember } from "../src/central.ts";
import type { Member } from "../src/contract.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

const ISS = "https://id.hglobal1985.com";
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", use: "sig", alg: "RS256" };
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
function token(sub: string) {
  const now = Math.floor(Date.now() / 1000);
  const h = b64({ alg: "RS256", typ: "at+jwt", kid: "k1" });
  const p = b64({ iss: ISS, aud: ISS, app_id: "learn", sub, exp: now + 600 });
  return `${h}.${p}.${createSign("RSA-SHA256").update(`${h}.${p}`).sign(privateKey).toString("base64url")}`;
}

test("新會員：沒勾 Amway 不提醒（勾了但沒填完才提醒）；會員中心暫時查不到不記住；fresh=1 立刻拿最新獎銜", async (t) => {
  // fresh=1：10 秒內剛問過的不重複問會員中心（2026-12-23 減少重複詢問），所以每次改完資料都往後 11 秒。
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  // 模擬會員中心：amway 內容可隨時改，也可模擬暫時故障。
  let amway: unknown = { enabled: false, fields: {} };
  let amwayDown = false;
  let legalName = "王小明"; // 本名必填（杜杜龍 2026-11-23）
  setCentralFetch((url) => {
    const ok = (b: unknown) => Promise.resolve(new Response(JSON.stringify(b), { status: 200 }));
    if (url.endsWith("/oauth/jwks")) return ok({ keys: [jwk] });
    if (url.endsWith("/v1/me/amway")) return amwayDown ? Promise.resolve(new Response("{}", { status: 503 })) : ok(amway);
    if (url.endsWith("/v1/amway/field-definitions")) return ok([{ key: "rank", options: [{ value: "none", label: "無" }, { value: "gold", label: "金章" }] }]);
    if (url.endsWith("/v1/me/profile")) return ok({ fields: { display_name: { value: "新會員" }, legal_name: { value: legalName }, job_title: { value: ["老師"] } }, info: { google_email: "g@example.com" } });
    if (url.endsWith("/v1/eligibility/context")) return ok({ member_id: "m_new", roles: [], hglobal_verified: false, center: null });
    if (url.includes("/v1/vocab/suggestions")) return ok({ suggestions: [] });
    return Promise.resolve(new Response("{}", { status: 404 }));
  });
  const env: Env = { DB: createTestDb() };
  const me = async (qs = "") => {
    if (qs) t.mock.timers.tick(11_000);
    return ((await (await handleApi(new Request(`https://learn.test/api/v2/me${qs}`, { headers: { authorization: `Bearer ${token("m_new")}` } }), env)).json()) as { member: Member }).member;
  };

  // ① 會員中心暫時查不到：不提醒，但也不能把「沒有缺漏」記住
  amwayDown = true;
  assert.deepEqual((await me("?fresh=1")).profileMissing ?? [], []);
  amwayDown = false;
  // 身份三選一（杜杜龍 2026-12-14）：還沒選過身份的會員（舊會員也一樣）一定提醒；選過（identity_at 有值）才不提醒。
  assert.deepEqual((await me()).profileMissing ?? [], ["身份"]);
  assert.equal((await me()).identityConfirmed, false);
  await env.DB.prepare("INSERT INTO member_profiles (sub, identity_at) VALUES (?, datetime('now')) ON CONFLICT(sub) DO UPDATE SET identity_at = datetime('now')").bind("m_new").run();
  assert.equal((await me()).identityConfirmed, true);
  // ② 恢復後（不用等快取過期）：沒勾 Amway ＝非會員，本名有填就不提醒（杜杜龍 2026-12-03）；勾了但欄位沒填完才提醒
  assert.deepEqual((await me()).profileMissing ?? [], []);
  amway = { enabled: true, fields: { education_system: { value: "寰宇" } } };
  assert.ok(((await me("?fresh=1")).profileMissing ?? []).length > 0);

  // ③ 會員中心審核通過獎銜後：一般請求可能還是舊的快取，fresh=1 一定拿到最新
  amway = { enabled: true, fields: { education_system: { value: "寰宇" }, education_center: { value: "台北 100" }, rank: { value: "gold" }, upline_platinum: { value: "王大明" }, upline_diamond: { value: "李小華" } } };
  const fresh = await me("?fresh=1");
  assert.equal(fresh.rankLabel, "金章");
  assert.deepEqual(fresh.profileMissing ?? [], []);

  // Email 自動帶入 Google 登入信箱（中央 info.google_email；聯絡信箱空著時面板預先帶入）
  const view = (await (await handleApi(new Request("https://learn.test/api/v2/me/central-profile", { headers: { authorization: `Bearer ${token("m_new")}` } }), env)).json()) as { email: string; googleEmail: string };
  assert.equal(view.googleEmail, "g@example.com");
  assert.equal(view.email, "");

  // ④ 本名必填：沒填本名也要提醒（Email 不列入）；補上後 fresh=1 立刻不再提醒
  legalName = "";
  assert.deepEqual((await me("?fresh=1")).profileMissing, ["本名"]);
  legalName = "王小明";
  assert.deepEqual((await me("?fresh=1")).profileMissing ?? [], []);
});

test("基本資料：打勾／取消 Amway 與會員編號一起儲存（國家由伺服器依所在地帶入）", async () => {
  const calls: { url: string; body: unknown }[] = [];
  setCentralFetch((url, init) => {
    const ok = (b: unknown) => Promise.resolve(new Response(JSON.stringify(b), { status: 200 }));
    if (url.endsWith("/oauth/jwks")) return ok({ keys: [jwk] });
    if (init?.method === "PUT") {
      calls.push({ url, body: JSON.parse(String(init.body)) });
      return ok({ enabled: false });
    }
    if (url.endsWith("/v1/me/profile")) return ok({ fields: { legal_name: { value: "王小明" }, member_number: { value: [{ country: "TW", number: "TW0112342" }, { country: "JP", number: "A1" }] } }, info: {} });
    if (url.endsWith("/v1/me/amway")) return ok({ enabled: true, fields: {} });
    if (url.endsWith("/v1/amway/field-definitions")) return ok([{ key: "rank", options: [] }]);
    if (url.includes("/v1/vocab/suggestions")) return ok({ suggestions: [] });
    return Promise.resolve(new Response("{}", { status: 404 }));
  });
  const env: Env = { DB: createTestDb() };
  const put = (body: unknown) => handleApi(new Request("https://learn.test/api/v2/me/central-profile", { method: "PUT", headers: { authorization: `Bearer ${token("m_x")}`, "content-type": "application/json", "cf-ipcountry": "jp" }, body: JSON.stringify(body) }), env);
  // 畫面只顯示不含國碼的編號（TW0112342 → 0112342）
  const view = (await (await handleApi(new Request("https://learn.test/api/v2/me/central-profile", { headers: { authorization: `Bearer ${token("m_x")}` } }), env)).json()) as { memberNumber: string };
  assert.equal(view.memberNumber, "0112342");
  // 取消勾選
  const off = (await (await put({ setAmway: false })).json()) as { ok: boolean };
  assert.equal(off.ok, true);
  assert.deepEqual(calls.at(-1), { url: "https://id.hglobal1985.com/v1/me/amway/enabled", body: { enabled: false } });
  // 改會員編號：第一組換成新編號、國家沿用原本第一組的國家（TW），其餘組別照舊
  calls.length = 0;
  const num = (await (await put({ changes: [{ key: "member_number", value: "9475831" }] })).json()) as { ok: boolean };
  assert.equal(num.ok, true);
  assert.deepEqual(calls[0]?.body, { value: [{ country: "TW", number: "9475831" }, { country: "JP", number: "A1" }] });
});

test("會員編號：customized 為 false 時畫面留空；編號欄已移除（杜杜龍 2026-12-10），不再算沒填完", async () => {
  let customized: boolean | undefined = false;
  setCentralFetch((url) => {
    const ok = (b: unknown) => Promise.resolve(new Response(JSON.stringify(b), { status: 200 }));
    if (url.endsWith("/oauth/jwks")) return ok({ keys: [jwk] });
    if (url.endsWith("/v1/me/profile")) return ok({ fields: { legal_name: { value: "王小明" }, job_title: { value: "老師" }, contact_email: { value: "ming@gmail.com" }, member_number: { value: [{ country: "TW", number: "TW0112342" }], ...(customized === undefined ? {} : { customized }) } }, info: {} });
    if (url.endsWith("/v1/me/amway")) return ok({ enabled: true, fields: { education_system: { value: "寰宇" }, education_center: { value: "台北 100" }, rank: { value: "gold" }, upline_platinum: { value: "王大明" }, upline_diamond: { value: "李小華" } } });
    if (url.endsWith("/v1/amway/field-definitions")) return ok([{ key: "rank", options: [{ value: "none", label: "無" }, { value: "gold", label: "金章" }] }]);
    if (url.endsWith("/v1/eligibility/context")) return ok({ member_id: "m_n", roles: [], hglobal_verified: false, center: null });
    if (url.includes("/v1/vocab/suggestions")) return ok({ suggestions: [] });
    return Promise.resolve(new Response("{}", { status: 404 }));
  });
  const env: Env = { DB: createTestDb() };
  await env.DB.prepare("INSERT INTO member_profiles (sub, identity_at) VALUES (?, datetime('now'))").bind("m_n").run(); // 已選過身份
  const auth = { headers: { authorization: `Bearer ${token("m_n")}` } };
  const me = async (qs = "") => ((await (await handleApi(new Request(`https://learn.test/api/v2/me${qs}`, auth), env)).json()) as { member: Member }).member;
  const view = async () => (await (await handleApi(new Request("https://learn.test/api/v2/me/central-profile", auth), env)).json()) as { memberNumber: string };
  // 隨機編號還沒自己填過：畫面留空，但不再提醒（基本資料面板已沒有會員編號欄）
  assert.equal((await view()).memberNumber, "");
  assert.deepEqual((await me("?fresh=1")).profileMissing ?? [], []);
  // 自己填過之後：顯示（去掉國碼）、不再提醒（要換新的 token 避開 2 分鐘快取）
  customized = true;
  forgetMember("m_n");
  assert.equal((await view()).memberNumber, "0112342");
  assert.deepEqual((await me("?fresh=1")).profileMissing ?? [], []);
});

test("Email（杜杜龍 2026-12-20）：安麗事業經營者沒有真 Email 才提醒；登入信箱算有、Apple 代轉信箱不算", async () => {
  let profile: Record<string, unknown> = {};
  setCentralFetch((url) => {
    const ok = (b: unknown) => Promise.resolve(new Response(JSON.stringify(b), { status: 200 }));
    if (url.endsWith("/oauth/jwks")) return ok({ keys: [jwk] });
    if (url.endsWith("/v1/me/profile")) return ok(profile);
    if (url.endsWith("/v1/me/amway")) return ok({ enabled: true, fields: { education_system: { value: "寰宇" }, education_center: { value: "台北 100" }, rank: { value: "gold" }, upline_platinum: { value: "王大明" }, upline_diamond: { value: "李小華" } } });
    if (url.endsWith("/v1/amway/field-definitions")) return ok([{ key: "rank", options: [{ value: "gold", label: "金章" }] }]);
    if (url.endsWith("/v1/eligibility/context")) return ok({ member_id: "m_e", roles: [], hglobal_verified: false, center: null });
    if (url.includes("/v1/vocab/suggestions")) return ok({ suggestions: [] });
    return Promise.resolve(new Response("{}", { status: 404 }));
  });
  const env: Env = { DB: createTestDb() };
  await env.DB.prepare("INSERT INTO member_profiles (sub, identity_at) VALUES (?, datetime('now'))").bind("m_e").run();
  const base = { legal_name: { value: "王小明" }, job_title: { value: "老師" } };
  const gaps = async (p: Record<string, unknown>) => {
    profile = p;
    forgetMember("m_e");
    const auth = { headers: { authorization: `Bearer ${token("m_e")}` } };
    return ((await (await handleApi(new Request("https://learn.test/api/v2/me?fresh=1", auth), env)).json()) as { member: Member }).member.profileMissing ?? [];
  };
  assert.deepEqual(await gaps({ fields: base, info: {} }), ["Email"]);
  assert.deepEqual(await gaps({ fields: { ...base, contact_email: { value: "x@privaterelay.appleid.com" } }, info: {} }), ["Email"]);
  assert.deepEqual(await gaps({ fields: base, info: { google_email: "ming@gmail.com" } }), []);
  assert.deepEqual(await gaps({ fields: { ...base, contact_email: { value: "ming@yahoo.com.tw" } }, info: {} }), []);
});
