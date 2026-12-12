import { test } from "node:test";
import assert from "node:assert/strict";
import { SHARE_NO_RE, shareLabel, twYear } from "../src/core/locker-share-no.ts";

// 杜杜龍 2026-12-12：檔案網址 /TW9475831/2026a001，a001～z999，不夠用從 aa001 開始。
test("儲存櫃檔案編號：a001～z999 之後接 aa001", () => {
  assert.equal(shareLabel(2026, 1), "2026a001");
  assert.equal(shareLabel(2026, 999), "2026a999");
  assert.equal(shareLabel(2026, 1000), "2026b001");
  assert.equal(shareLabel(2026, 26 * 999), "2026z999");
  assert.equal(shareLabel(2026, 26 * 999 + 1), "2026aa001");
  assert.ok(SHARE_NO_RE.test("2026aa001") && !SHARE_NO_RE.test("2026a01"));
});

test("年份照台灣時間", () => {
  assert.equal(twYear("2026-12-31T17:00:00.000Z"), 2027);
  assert.equal(twYear("2026-12-31T15:00:00.000Z"), 2026);
});
