import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 杜杜龍 2026-12-08 健康檢查：純統計／已讀的寫入不必補推播（少幾趟資料庫）；真的會發通知的寫入當下就推播。Email 改由每分鐘的排程寄（2026-12-23）。
test("統計類寫入不觸發補寄；其他寫入照常觸發", async () => {
  const db = createTestDb();
  let notifQueries = 0;
  const spy = { ...db, prepare: (sql: string) => { if (/FROM notifications\s+WHERE pushed/i.test(sql)) notifQueries++; return db.prepare(sql); }, batch: db.batch } as typeof db;
  const jwk = await crypto.subtle.exportKey("jwk", ((await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair).privateKey);
  const env: Env = { DB: spy, DEMO_LOGIN: "on", VAPID_PRIVATE_JWK: JSON.stringify(jwk) } as Env;
  const call = async (method: string, path: string, token?: string, body?: unknown) => handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
  const token = ((await (await call("POST", "/auth/demo", undefined, { sub: "demo-student" })).json()) as { token: string }).token;
  notifQueries = 0;
  assert.equal((await call("POST", "/usage", token, { kind: "visit", device: "mobile", os: "ios" })).status, 200);
  assert.equal(notifQueries, 0, "使用統計不查通知");
  await call("POST", "/client-errors", undefined, { kind: "x", message: "m" });
  assert.equal(notifQueries, 0, "前台錯誤回報不查通知");
  await call("POST", "/notifications/read-many", token, { ids: ["x"] });
  assert.equal(notifQueries, 0, "標成已讀不查通知");
  const r = await call("POST", "/my-lists", token, { title: "清單" });
  assert.ok(r.status < 400);
  assert.ok(notifQueries > 0, "其他寫入照常補送通知");
});
