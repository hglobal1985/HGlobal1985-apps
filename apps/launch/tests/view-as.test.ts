import assert from "node:assert/strict";
import { generateKeyPairSync, createSign } from "node:crypto";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { setCentralFetch } from "../src/central.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 檢視身份（杜杜龍 2026-12-12）：只有超級管理員、只能讀。
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", use: "sig", alg: "RS256" };
const ISS = "https://id.hglobal1985.com";
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
const token = (sub: string) => {
  const now = Math.floor(Date.now() / 1000);
  const h = b64({ alg: "RS256", typ: "at+jwt", kid: "k1" });
  const p = b64({ iss: ISS, aud: ISS, app_id: "learn", sub, exp: now + 3600 });
  return `${h}.${p}.${createSign("RSA-SHA256").update(`${h}.${p}`).sign(privateKey).toString("base64url")}`;
};

test("檢視身份：超級管理員換成指定會員的身份（只能讀）；其他人與寫入一律擋下", async () => {
  setCentralFetch(async (url, init) => {
    const path = url.replace(ISS, "");
    const ok = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
    const who = /"sub":"(\w+)"/.exec(Buffer.from(String((init?.headers as Record<string, string>)?.authorization ?? "").split(".")[1] ?? "", "base64url").toString())?.[1];
    if (path === "/oauth/jwks") return ok({ keys: [jwk] });
    if (path === "/v1/eligibility/context") return ok({ member_id: who, roles: who === "m_boss" ? [{ role: "super_admin" }] : [], hglobal_verified: true, center: null });
    if (path.startsWith("/v1/eligibility/staff")) return who === "m_boss" ? ok({ assignable_roles: [{ value: "president", label: "會長" }], members: [{ member_id: "m_b", display_name: "小白", education_center: "新竹中心", roles: [{ role: "president" }] }] }) : ok({}, 403);
    return new Response("{}", { status: 404 });
  });
  const env: Env = { DB: createTestDb() };
  const call = (who: string, method: string, path: string, as?: string) => handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { authorization: `Bearer ${token(who)}`, ...(as ? { "x-view-as": as } : {}), ...(method === "GET" ? {} : { "content-type": "application/json" }) }, body: method === "GET" ? undefined : "{}" }), env);

  const me = (await (await call("m_boss", "GET", "/me", "m_b")).json()) as { member: { sub: string; viewAs?: boolean; titles: string[]; role: string } };
  assert.deepEqual([me.member.sub, me.member.viewAs, me.member.titles, me.member.role], ["m_b", true, ["會長"], "student"], "換成那位會員的身份與職務，不帶超級管理員的權限");
  assert.equal((await call("m_boss", "POST", "/locker/terms", "m_b")).status, 403, "檢視身份時不能寫入");
  assert.equal((await call("m_x", "GET", "/me", "m_b")).status, 403, "不是超級管理員不能用");
  assert.equal((await call("m_boss", "GET", "/me", "m_nobody")).status, 404, "查不到的會員不組出空白身份");
  const real = (await (await call("m_boss", "GET", "/me")).json()) as { member: { sub: string; viewAs?: boolean } };
  assert.deepEqual([real.member.sub, real.member.viewAs], ["m_boss", undefined]);
  const list = await call("m_boss", "GET", "/view-as/members", "m_b");
  assert.equal(list.status, 200, "挑會員的名單用本人身份");
  assert.deepEqual(((await list.json()) as { members: { memberId: string; roles: string[] }[] }).members.map((m) => [m.memberId, m.roles]), [["m_b", ["president"]]]);
  assert.equal((await call("m_x", "GET", "/view-as/members")).status, 403);
  // 只指定獎銜（杜杜龍 2026-12-16）：組一位該獎銜的示範會員，沒有中心、沒有職務；不存在的獎銜擋下。
  const byRank = (await (await call("m_boss", "GET", "/me", "rank:Platinum")).json()) as { member: { sub: string; viewAs?: boolean; rank: { code: string } | null; titles: string[] } };
  assert.deepEqual([byRank.member.sub, byRank.member.viewAs, byRank.member.rank?.code, byRank.member.titles], ["viewas-rank.Platinum", true, "Platinum", []]);
  assert.equal((await call("m_boss", "GET", "/me", "rank:Nope")).status, 400);
  assert.equal((await call("m_x", "GET", "/me", "rank:Platinum")).status, 403, "不是超級管理員不能用");
});
