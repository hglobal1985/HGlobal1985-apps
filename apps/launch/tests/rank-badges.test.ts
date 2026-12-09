import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

import { generateKeyPairSync, createSign } from "node:crypto";
import { parseRankBadges, setCentralFetch } from "../src/central.ts";
import type { Member } from "../src/contract.ts";

test("中央徽章資料解析：只收 https 完整網址與完整範圍，沒有徽章為 null", () => {
  const m = parseRankBadges([
    { key: "rank", options: [
      { value: "none", label: "無", badge_url: null, badge: null },
      { value: "diamond", label: "鑽石", badge_url: "https://id.hglobal1985.com/badges/diamond.png?v=1", badge: { width: 380, height: 720, art_top: 137, art_bottom: 593 } },
      { value: "bad1", label: "x", badge_url: "http://insecure/x.png", badge: { width: 380, height: 720, art_top: 1, art_bottom: 2 } },
      { value: "bad2", label: "y", badge_url: "https://ok/y.png", badge: { width: 380, height: 0, art_top: 1, art_bottom: 2 } },
    ] },
  ]);
  assert.equal(m.get("none"), null);
  assert.deepEqual(m.get("diamond"), { url: "https://id.hglobal1985.com/badges/diamond.png?v=1", width: 380, height: 720, top: 137, bottom: 593, ref: 720 });
  assert.equal(m.get("bad1"), null);
  assert.equal(m.get("bad2"), null);
});

test("/me：徽章用中央給的網址與圖案範圍；中央說沒有徽章就不顯示；中央讀不到才暫用本地備援", async () => {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", use: "sig", alg: "RS256" };
  const ISS = "https://id.hglobal1985.com";
  const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const token = (sub: string) => {
    const now = Math.floor(Date.now() / 1000);
    const h = b64({ alg: "RS256", typ: "at+jwt", kid: "k1" });
    const p = b64({ iss: ISS, aud: ISS, app_id: "learn", sub, exp: now + 600 });
    return `${h}.${p}.${createSign("RSA-SHA256").update(`${h}.${p}`).sign(privateKey).toString("base64url")}`;
  };
  let rankValue = "diamond";
  const defsDown = false;
  const options = [
    { value: "none", label: "無", badge_url: null, badge: null },
    { value: "diamond", label: "鑽石", badge_url: "https://id.hglobal1985.com/badges/diamond.png?v=3", badge: { width: 380, height: 720, art_top: 137, art_bottom: 593 } },
  ];
  setCentralFetch((url) => {
    const ok = (b: unknown) => Promise.resolve(new Response(JSON.stringify(b), { status: 200 }));
    if (url.endsWith("/oauth/jwks")) return ok({ keys: [jwk] });
    if (url.endsWith("/v1/me/amway")) return ok({ enabled: true, fields: { education_system: { value: "寰宇" }, education_center: { value: "台北 100" }, rank: { value: rankValue } } });
    if (url.endsWith("/v1/amway/field-definitions")) return defsDown ? Promise.resolve(new Response("{}", { status: 503 })) : ok([{ key: "rank", options }]);
    if (url.endsWith("/v1/me/profile")) return ok({ fields: { display_name: { value: "會員" } } });
    if (url.endsWith("/v1/eligibility/context")) return ok({ member_id: "m_b", roles: [], hglobal_verified: true, center: null });
    if (url.includes("/v1/vocab/suggestions")) return ok({ suggestions: [] });
    return Promise.resolve(new Response("{}", { status: 404 }));
  });
  const env: Env = { DB: createTestDb() };
  const me = async () => ((await (await handleApi(new Request("https://learn.test/api/v2/me?fresh=1", { headers: { authorization: `Bearer ${token("m_b")}` } }), env)).json()) as { member: Member }).member;
  const a = await me();
  assert.equal(a.rankBadge, "https://id.hglobal1985.com/badges/diamond.png?v=3");
  assert.deepEqual(a.rankBadgeArt, { width: 380, height: 720, top: 137, bottom: 593, ref: 720 });
  rankValue = "none";
  const b = await me();
  assert.equal(b.rankBadge, null); // 中央說沒有徽章
  assert.equal(b.rankBadgeArt, null);
});

test("獎章版本（串接指令 2026-12-09.12）：ref_height 解析、徽章依會員自己選的版本、GET／PUT /me/badge-set", async () => {
  // ref_height：有就用，沒有等於圖高
  const parsed = parseRankBadges([{ key: "rank", options: [{ value: "Diamond", label: "鑽石", badge_url: "https://id.hglobal1985.com/badges/2016/Diamond.png?v=2", badge: { set: "2016", width: 365, height: 220, art_top: 0, art_bottom: 220, ref_height: 300 } }] }]);
  assert.equal(parsed.get("Diamond")?.ref, 300);

  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", use: "sig", alg: "RS256" };
  const ISS = "https://id.hglobal1985.com";
  const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const token = (sub: string) => {
    const now = Math.floor(Date.now() / 1000);
    const h = b64({ alg: "RS256", typ: "at+jwt", kid: "k1" });
    const p = b64({ iss: ISS, aud: ISS, app_id: "learn", sub, exp: now + 600 });
    return `${h}.${p}.${createSign("RSA-SHA256").update(`${h}.${p}`).sign(privateKey).toString("base64url")}`;
  };
  const choice: Record<string, string | null> = { m_a: null, m_b: "2016" };
  const sets = [{ id: "2019_A60_PHOTO", label: "2019 A60 實拍版", is_default: true }, { id: "2016", label: "2016 版", is_default: false }];
  const badge = (set: string) => ({ set, badge_url: `https://id.hglobal1985.com/badges/${set}/Diamond.png?v=1`, badge: { set, width: 100, height: 200, art_top: 10, art_bottom: 190, ref_height: 250 } });
  const puts: unknown[] = [];
  setCentralFetch(async (url, init) => {
    const ok = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
    const auth = String((init?.headers as Record<string, string>)?.authorization ?? "");
    const sub = JSON.parse(Buffer.from(auth.split(".")[1] ?? "", "base64url").toString() || "{}").sub as string;
    const mine = choice[sub] ?? "2019_A60_PHOTO";
    if (url.endsWith("/oauth/jwks")) return ok({ keys: [jwk] });
    if (url.endsWith("/v1/me/amway")) return ok({ enabled: true, fields: { education_system: { value: "寰宇" }, education_center: { value: "台北 100" }, rank: { value: "Diamond" } } });
    if (url.endsWith("/v1/amway/field-definitions")) return ok([{ key: "rank", options: [{ value: "Diamond", label: "鑽石", ...badge(mine), badges: [badge("2019_A60_PHOTO"), { set: "2016", badge_url: null, badge: null }] }] }]);
    if (url.endsWith("/v1/me/badge-set")) {
      if (init?.method === "PUT") {
        const body = JSON.parse(String(init.body));
        puts.push(body);
        if (body.set === "nope") return new Response(JSON.stringify({ error: { code: "invalid_field", message: "沒有這個獎章版本" } }), { status: 422 });
        choice[sub] = body.set;
        return ok({ set: body.set ?? "2019_A60_PHOTO", chosen: body.set !== null, default: "2019_A60_PHOTO", sets });
      }
      return ok({ set: mine, chosen: !!choice[sub], default: "2019_A60_PHOTO", sets });
    }
    if (url.endsWith("/v1/me/profile")) return ok({ fields: { display_name: { value: "會員" } } });
    if (url.endsWith("/v1/eligibility/context")) return ok({ member_id: sub, roles: [], hglobal_verified: true, center: null });
    if (url.includes("/v1/vocab/suggestions")) return ok({ suggestions: [] });
    return new Response("{}", { status: 404 });
  });
  const env: Env = { DB: createTestDb() };
  const call = async (sub: string, method: string, path: string, body?: unknown) => handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { authorization: `Bearer ${token(sub)}`, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
  const me = async (sub: string) => ((await (await call(sub, "GET", "/me?fresh=1")).json()) as { member: Member }).member;
  // 兩位會員各看到自己選的版本（不可共用同一份快取）
  assert.match((await me("m_a")).rankBadge ?? "", /\/2019_A60_PHOTO\//);
  const b = await me("m_b");
  assert.match(b.rankBadge ?? "", /\/2016\//);
  assert.equal(b.rankBadgeArt?.ref, 250);
  assert.match((await me("m_a")).rankBadge ?? "", /\/2019_A60_PHOTO\//);

  // 選擇畫面：版本清單照中央；某版本沒有這個獎銜的圖時用預設版本的圖示意
  const v = (await (await call("m_a", "GET", "/me/badge-set")).json()) as { set: string; chosen: boolean; sample: boolean; sets: { id: string; preview: { url: string } | null }[] };
  assert.equal(v.set, "2019_A60_PHOTO");
  assert.equal(v.chosen, false);
  assert.equal(v.sample, false);
  assert.deepEqual(v.sets.map((s) => s.id), ["2019_A60_PHOTO", "2016"]);
  assert.match(v.sets[1].preview?.url ?? "", /\/2019_A60_PHOTO\//);

  // 變更：存檔後徽章立刻換版本；null＝回預設；不存在的版本原文回給畫面
  assert.equal((await call("m_a", "PUT", "/me/badge-set", { set: "2016" })).status, 200);
  assert.match((await me("m_a")).rankBadge ?? "", /\/2016\//);
  assert.equal((await call("m_a", "PUT", "/me/badge-set", { set: null })).status, 200);
  const bad = await call("m_a", "PUT", "/me/badge-set", { set: "nope" });
  assert.equal(bad.status, 422);
  assert.equal((await call("m_a", "PUT", "/me/badge-set", { set: 3 })).status, 400);
  assert.deepEqual(puts, [{ set: "2016" }, { set: null }, { set: "nope" }]);
});
