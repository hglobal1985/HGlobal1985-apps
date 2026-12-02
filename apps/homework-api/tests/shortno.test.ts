import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { ActivityCard } from "../src/contract.ts";
import type { Env } from "../src/env.ts";
import { createTestDb, memR2 } from "./sqlite-d1.ts";

test("課程短網址編號：從 1 開始依序加一，首頁清單帶出編號", async () => {
  const env: Env = { DB: createTestDb(), FILES: memR2(), DEV_LOGIN: "on" };
  const call = (method: string, path: string, body?: unknown) =>
    handleApi(new Request("https://x/api" + path, { method, headers: { authorization: "Bearer dev:admin1", "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }), env);
  for (const t of ["甲", "乙", "丙"]) assert.equal((await call("POST", "/activities", { title: t })).status, 200);
  const home = (await (await call("GET", "/home")).json()) as ActivityCard[];
  assert.deepEqual(home.map((a) => a.shortNo).sort((a, b) => a - b), [1, 2, 3]);
});
