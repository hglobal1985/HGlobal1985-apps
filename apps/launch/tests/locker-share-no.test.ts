import { test } from "node:test";
import assert from "node:assert/strict";
import { SHARE_CODE_CHARS, SHARE_CODE_RE, newShareCode, normalizeShareKey, shareLabel, twYear } from "../src/core/locker-share-no.ts";

// 杜杜龍 2026-12-12：檔案網址 /TW9475831/2026-k7m4x（年份-5 個亂碼，不用容易看錯、聽錯的字）。
test("儲存櫃檔案編號：年份-5 個亂碼，只用 17 個字", () => {
  assert.equal(SHARE_CODE_CHARS, "23456789fhkmrtwxy");
  for (let i = 0; i < 500; i++) {
    const c = newShareCode(2026);
    assert.ok(SHARE_CODE_RE.test(c), c);
    assert.ok(!/[01ilzsbgquvcdepnaj]/.test(c.slice(5)), c);
  }
});

test("網址大小寫都認，舊的流水號也認", () => {
  assert.deepEqual(normalizeShareKey("2026-K7M4X"), { col: "share_code", value: "2026-k7m4x" });
  assert.deepEqual(normalizeShareKey("2026a406"), { col: "share_no", value: "2026a406" });
  assert.equal(normalizeShareKey("2026-k7m4"), null);
  assert.equal(normalizeShareKey("2026-s7m4x"), null);
  assert.equal(shareLabel(2026, 26 * 999 + 1), "2026aa001");
});

test("年份照台灣時間", () => {
  assert.equal(twYear("2026-12-31T17:00:00.000Z"), 2027);
  assert.equal(twYear("2026-12-31T15:00:00.000Z"), 2026);
});
