import assert from "node:assert/strict";
import { generateKeyPairSync, createSign } from "node:crypto";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { setCentralFetch } from "../src/central.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 串接指令 2026-12-09.8 第 60 項：會後會小組白金領導人的關聯詞照 field-definitions 的 suggest 呼叫，不寫死 pool=after_meeting_group。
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

test("會後會小組的建議改問欄位定義的 suggest 詞庫（上手白金）", async () => {
  const asked: string[] = [];
  setCentralFetch(async (url) => {
    const path = url.replace(ISS, "");
    const ok = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
    if (path === "/oauth/jwks") return ok({ keys: [jwk] });
    if (path === "/v1/amway/field-definitions") return ok({ fields: [{ key: "after_meeting_group", label: "會後會小組白金領導人", suggest: "upline_platinum" }] });
    if (path.startsWith("/v1/vocab/suggestions")) {
      asked.push(new URL(url).searchParams.get("pool") ?? "");
      return ok({ suggestions: ["王大明"] });
    }
    if (path === "/v1/eligibility/context") return ok({ member_id: "m_a", roles: [], hglobal_verified: true, center: null });
    return new Response("{}", { status: 404 });
  });
  const env: Env = { DB: createTestDb() };
  const res = await handleApi(new Request("https://learn.test/api/v2/me/vocab?pool=after_meeting_group&q=%E7%8E%8B", { headers: { authorization: `Bearer ${token("m_a")}` } }), env);
  assert.equal(res.status, 200);
  assert.deepEqual(asked, ["upline_platinum"]);
});
