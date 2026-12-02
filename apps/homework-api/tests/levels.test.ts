import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { DEFAULT_LEVEL_RULES, levelInfo, type LevelView } from "../src/contract.ts";
import type { Env } from "../src/env.ts";
import { createTestDb, memR2 } from "./sqlite-d1.ts";

test("等級計算：無上限、起點與升級門檻正確", () => {
  const r = DEFAULT_LEVEL_RULES; // 8、12、16…
  assert.equal(levelInfo(0, r).level, 1);
  assert.equal(levelInfo(7, r).level, 1);
  assert.deepEqual(levelInfo(8, r), { level: 2, xp: 8, floor: 8, next: 20, into: 0, need: 12 });
  assert.equal(levelInfo(20, r).level, 3);
  assert.ok(levelInfo(100000, r).level > 100, "沒有上限");
  assert.equal(levelInfo(-5, r).level, 1);
});

test("等級規則：任何人能讀，只有超級管理員能改，數值會被限制", async () => {
  const env: Env = { DB: createTestDb(), FILES: memR2(), DEV_LOGIN: "on" };
  const call = (who: string, method: string, body?: unknown) =>
    handleApi(new Request("https://x/api" + (method === "PUT" ? "/admin/levels" : "/levels"), { method, headers: { authorization: `Bearer dev:${who}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }), env);
  const v = (await (await call("amy", "GET")).json()) as LevelView;
  assert.deepEqual(v.rules, DEFAULT_LEVEL_RULES);
  assert.equal(v.mine.level, 1);
  assert.equal(v.canEdit, false);
  assert.equal((await call("amy", "PUT", { ...DEFAULT_LEVEL_RULES, firstStep: 3 })).status, 403);
  assert.equal((await call("admin1", "PUT", { pointXp: 0, submitXp: 0, firstStep: 5, stepGrow: 1 })).status, 400);
  const ok = (await (await call("admin1", "PUT", { pointXp: 2, submitXp: 5, firstStep: 0, stepGrow: 99999 })).json()) as LevelView;
  assert.equal(ok.rules.firstStep, 1, "下限");
  assert.equal(ok.rules.stepGrow, 10000, "上限");
  assert.equal(((await (await call("amy", "GET")).json()) as LevelView).rules.pointXp, 2, "所有人套用新規則");
});
