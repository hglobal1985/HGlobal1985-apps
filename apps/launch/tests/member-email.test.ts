// 會員 Email（杜杜龍 2026-12-20）：Apple 代轉信箱不算拿到 Email；常見網域打錯字會提示。
import { test } from "node:test";
import assert from "node:assert/strict";
import { emailFormatOk, emailTypoHint, realEmail } from "../src/contract/email.ts";

test("真的 Email：格式要對、Apple 代轉信箱不算", () => {
  assert.equal(realEmail("amy@gmail.com"), true);
  assert.equal(realEmail(" Amy@Gmail.com "), true);
  assert.equal(realEmail("abc123@privaterelay.appleid.com"), false);
  assert.equal(realEmail(""), false);
  assert.equal(realEmail(null), false);
  assert.equal(realEmail("amy@gmail"), false);
  assert.equal(emailFormatOk("a b@gmail.com"), false);
});

test("常見網域打錯字提示", () => {
  assert.equal(emailTypoHint("amy@gmial.com"), "amy@gmail.com");
  assert.equal(emailTypoHint("amy@gmail.con"), "amy@gmail.com");
  assert.equal(emailTypoHint("amy@yahoo.com.tw"), null);
  assert.equal(emailTypoHint("amy@company.com.tw"), null);
  assert.equal(emailTypoHint("amy"), null);
});
