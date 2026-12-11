import assert from "node:assert/strict";
import { test } from "node:test";
import { coupleIdOf } from "../src/routes/assist.ts";

// 杜杜龍 2026-12-11 回報「修改夫妻」出現「找不到這一對夫妻」：總路由表傳進來的只有括號抓到的部分，編號在第 0 格。
test("夫妻編號：取第 0 格、先解碼再編碼，不會變成 undefined 或重複編碼", () => {
  assert.equal(coupleIdOf(["cpl_123"]), "cpl_123");
  assert.equal(coupleIdOf(["mn%3AAB12"]), "mn%3AAB12");
  assert.throws(() => coupleIdOf([]));
  assert.throws(() => coupleIdOf(["undefined"]));
});
