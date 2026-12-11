import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

test("編輯面板區塊順序：公開讀取、只有超級管理員能改、去重與清理", async () => {
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on" };
  const call = async <T,>(method: string, path: string, token?: string, body?: unknown) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", undefined, { sub })).data.token;
  const admin = await login("demo-admin");
  const president = await login("demo-president");
  assert.deepEqual((await call("GET", "/block-order")).data, { order: [] });
  assert.equal((await call("PUT", "/admin/block-order", president, { order: ["課表管理"] })).status, 403);
  assert.equal((await call("PUT", "/admin/block-order", admin, { order: [" 課表管理 ", "基本資料", "課表管理", 3, ""] })).status, 200);
  assert.deepEqual((await call("GET", "/block-order")).data, { order: ["課表管理", "基本資料"] });
});

test("Google 地圖網址取地點名稱（停車資訊自動填名稱）", async () => {
  const { googlePlaceName, fetchLinkInfo } = await import("../src/link-title.ts");
  assert.equal(googlePlaceName(new URL("https://www.google.com/maps/place/%E5%98%89%E8%B1%90%E5%85%AC%E6%9C%89%E5%81%9C%E8%BB%8A%E5%A0%B4/@24.8,121.0,17z")), "嘉豐公有停車場");
  assert.equal(googlePlaceName(new URL("https://www.google.com/maps/search/?api=1&query=24.8,121.0")), null);
  assert.equal(googlePlaceName(new URL("https://example.com/maps/place/x")), null);
  const fake = (async (url: string) => (String(url).includes("goo.gl") ? new Response(null, { status: 302, headers: { location: "https://www.google.com/maps/place/%E5%81%9C%E8%BB%8A%E5%A0%B4A/@1,2,3z" } }) : new Response("x"))) as typeof fetch;
  assert.equal((await fetchLinkInfo(new URL("https://maps.app.goo.gl/abc"), fake)).title, "停車場A");
});
