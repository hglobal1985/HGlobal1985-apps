import { test } from "node:test";
import assert from "node:assert/strict";
import { createTokenVerifier, KeysUnavailable } from "../../../packages/server-shared/src/central-verify.ts";

// 杜杜龍 2026-12-12 永久指示：登入後不論任何情況都維持登入。會員中心公鑰抓不到時，不可回「未登入」（null），要丟出「暫時無法驗證」。
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const token = `${b64({ alg: "RS256", typ: "at+jwt", kid: "k1" })}.${b64({ sub: "m1" })}.c2ln`;

test("公鑰抓不到時丟出 KeysUnavailable，不當成未登入", async () => {
  const v = createTokenVerifier("https://id.example", "learn", () => (async () => new Response("down", { status: 503 })) as typeof fetch);
  await assert.rejects(v.verify(token), KeysUnavailable);
});

test("連線失敗也一樣丟出 KeysUnavailable", async () => {
  const v = createTokenVerifier("https://id.example", "learn", () => (async () => { throw new TypeError("network"); }) as typeof fetch);
  await assert.rejects(v.verify(token), KeysUnavailable);
});

test("憑證格式錯誤照舊回 null", async () => {
  const v = createTokenVerifier("https://id.example", "learn", () => (async () => new Response("down", { status: 503 })) as typeof fetch);
  assert.equal(await v.verify("abc"), null);
});
