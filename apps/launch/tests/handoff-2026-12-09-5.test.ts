import assert from "node:assert/strict";
import { generateKeyPairSync, createSign } from "node:crypto";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { lookupAvatar, lookupSharerRank, lookupSharerTitle, prefetchMemberFields, serviceToken, setCentralFetch } from "../src/central.ts";
import type { Env } from "../src/d1.ts";
import { createWorker } from "../src/worker.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 串接指令 2026-12-09.5：舊公開網址代碼轉址（檢查清單 57）＋效率建議（整批 lookup、Token 重複使用、先看職務再呼叫）。
const ISS = "https://id.hglobal1985.com";
const ok = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });

test("舊代碼：中央回 moved:true 時網頁永久轉址（308）到目前代碼；沒有 moved 照原樣顯示", async () => {
  setCentralFetch(async (url, init) => {
    const path = url.replace(ISS, "");
    if (path === "/v1/service/token") return ok({ access_token: "svc", expires_in: 600 });
    if (path === "/v1/apps/learn/members/resolve-code") {
      const code = (JSON.parse(String(init?.body)) as { code: string }).code;
      if (code === "TW1111111") return ok({ member_id: "m_old", moved: true });
      if (code === "TW3333333") return ok({ member_id: "m_now" });
      return ok({ error: { code: "not_found" } }, 404);
    }
    if (path === "/v1/apps/learn/members/lookup") return ok({ members: [{ member_id: "m_old", fields: { public_code: "TW2222222" } }, { member_id: "m_now", fields: { public_code: "TW3333333" } }] });
    return new Response("{}", { status: 404 });
  });
  const worker = createWorker({ "/index.html": { type: "text/html; charset=utf-8", data: btoa("<html><head></head><body></body></html>") } });
  const env: Env = { DB: createTestDb(), CENTRAL_SERVICE_SECRET: "s" };
  const moved = await worker.fetch(new Request("https://learn.test/tw1111111/bookcase?x=1"), env);
  assert.equal(moved.status, 308);
  assert.equal(moved.headers.get("location"), "/TW2222222/bookcase?x=1");
  const same = await worker.fetch(new Request("https://learn.test/TW3333333"), env);
  assert.notEqual(same.status, 308);
  const unknown = await worker.fetch(new Request("https://learn.test/TW9999999"), env);
  assert.notEqual(unknown.status, 308);
});

test("整批查：150 位一次預先讀成 2 次 lookup（上限 100），之後單人查詢直接用快取；同時很多查詢只換一次 Token", async () => {
  const calls: { path: string; ids: number; fields: string[] }[] = [];
  let tokens = 0;
  setCentralFetch(async (url, init) => {
    const path = url.replace(ISS, "");
    if (path === "/v1/service/token") {
      tokens++;
      await new Promise((r) => setTimeout(r, 5));
      return ok({ access_token: "svc2", expires_in: 600 });
    }
    if (path === "/v1/apps/learn/members/lookup") {
      const b = JSON.parse(String(init?.body)) as { member_ids: string[]; fields: string[] };
      calls.push({ path, ids: b.member_ids.length, fields: b.fields });
      return ok({ members: b.member_ids.map((id) => ({ member_id: id, rank_label: "白金", fields: { job_title: ["講師"], avatar: `https://img.test/${id}.jpg` } })) });
    }
    return new Response("{}", { status: 404 });
  });
  const subs = Array.from({ length: 150 }, (_, i) => `b_${i}`);
  await prefetchMemberFields("s2", subs, ["rank", "job_title", "avatar"]);
  assert.equal(calls.length, 2, "三個欄位合成一次呼叫，只分 100＋50 兩批（2026-12-09.9 檢查清單 61）");
  assert.ok(calls.every((c) => c.ids <= 100 && c.fields.length === 3));
  const before = calls.length;
  assert.equal((await lookupSharerRank("s2", "b_7"))?.rankLabel, "白金");
  assert.equal(await lookupSharerTitle("s2", "b_7"), "講師");
  assert.equal(await lookupAvatar("s2", "b_149"), "https://img.test/b_149.jpg");
  assert.equal(calls.length, before, "預先讀過的不再一位打一次");
  assert.ok(tokens <= 1, "Token 重複使用");
  const all = await Promise.all(Array.from({ length: 20 }, () => serviceToken("s2")));
  assert.ok(all.every((t) => t === all[0]));
  assert.ok(tokens <= 1, "同時很多查詢共用同一次換發");
});

test("先看職務再呼叫：一般會員開畫面不打 eligibility/reviews 與 eligibility/staff", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", use: "sig", alg: "RS256" };
  const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const h = b64({ alg: "RS256", typ: "at+jwt", kid: "k1" });
  const p = b64({ iss: ISS, aud: ISS, app_id: "learn", sub: "m_plain", exp: now + 3600 });
  const t = `${h}.${p}.${createSign("RSA-SHA256").update(`${h}.${p}`).sign(privateKey).toString("base64url")}`;
  const hit: string[] = [];
  setCentralFetch(async (url) => {
    const path = url.replace(ISS, "");
    if (path === "/oauth/jwks") return ok({ keys: [jwk] });
    if (path === "/v1/eligibility/context") return ok({ member_id: "m_plain", roles: [], hglobal_verified: true, center: null });
    if (path.startsWith("/v1/eligibility/reviews") || path.startsWith("/v1/eligibility/staff")) hit.push(path);
    return ok({ error: { code: "forbidden" } }, 403);
  });
  const env: Env = { DB: createTestDb() };
  const get = (path: string) => handleApi(new Request(`https://learn.test/api/v2${path}`, { headers: { authorization: `Bearer ${t}` } }), env);
  assert.deepEqual(await (await get("/central-reviews")).json(), { available: false, scope: null, reviews: [] });
  assert.deepEqual(await (await get("/staff-roles/access")).json(), { available: false, assignable: [] });
  assert.equal((await get("/staff-roles?q=%E5%B0%8F")).status, 403);
  assert.deepEqual(hit, []);
});

test("全球獎銜（2026-12-09.6，檢查清單 58）：本站獎銜表跟著中央的選項順序與名稱同步，舊代碼不刪", async () => {
  const { syncRanks, ranks } = await import("../src/core/base.ts");
  const db = createTestDb();
  const before = await ranks(db);
  const codes = [...before.keys()];
  const i = codes.indexOf("Executive_Diamond");
  assert.ok(i > 0, "測試資料庫有執行專才鑽石");
  // 中央：在執行專才鑽石後面插入全球獎銜版本
  const opts = new Map<string, string>();
  for (const c of codes) {
    opts.set(c, before.get(c)!.name);
    if (c === "Executive_Diamond") opts.set("GAR_Executive_Diamond", "全球獎銜執行專才鑽石");
  }
  assert.equal(await syncRanks(db, opts, before), true);
  const after = await ranks(db);
  const order = [...after.values()].sort((a, b) => a.order - b.order).map((r) => r.code);
  assert.deepEqual(order.slice(i, i + 3), ["Executive_Diamond", "GAR_Executive_Diamond", codes[i + 1]]);
  assert.equal(after.get("GAR_Executive_Diamond")!.name, "全球獎銜執行專才鑽石");
  assert.equal(after.size, before.size + 1);
  assert.equal(await syncRanks(db, opts, after), false, "相同就不再寫");
});

test("審核入口：職務含秘書、審核員、會長任一個都顯示", async () => {
  const { memberOf } = await import("../src/core/base.ts");
  const base = { kind: "central", sub: "x", name: "x", token: "t", rankCode: "none", role: "student", hglobal: true, center: null } as never;
  for (const r of ["secretary", "reviewer", "president", "super_admin"]) assert.equal(memberOf({ ...(base as object), roles: [r] } as never, new Map()).reviewer, true, r);
  assert.equal(memberOf({ ...(base as object), roles: ["sound"] } as never, new Map()).reviewer, false);
});
