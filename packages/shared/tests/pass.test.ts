import assert from "node:assert/strict";
import { test } from "node:test";
import { friendCodeOf } from "../src/chat.ts";
import { isAutoCode, passCodeOf, passUrl } from "../src/pass.ts";

test("掃到的字是哪一個代碼：個人頁網址、只有編號、夫妻的 -1；別的網站、別的字都不算", () => {
  assert.equal(passCodeOf(passUrl("TW1234567")), "TW1234567");
  for (const s of ["https://learn.hglobal1985.com/tw1234567?r=TW999", "https://learn.hglobal1985.com/people/TW1234567", "https://id.hglobal1985.com/TW1234567", "http://localhost:8811/TW1234567", " tw1234567 ", "1234567"]) assert.equal(passCodeOf(s), "TW1234567", s);
  assert.equal(passCodeOf("https://learn.hglobal1985.com/TW1234567-2"), "TW1234567-2");
  for (const s of ["", "https://bad.example/TW1234567", "https://hglobal1985.com.bad.example/TW1234567", "https://learn.hglobal1985.com/find", "你好", "12", "javascript:alert(1)"]) assert.equal(passCodeOf(s), null, s);
});
test("系統配的代碼不拿給人看；同一張通行證也可以拿來加好友", () => {
  assert.deepEqual(["TW0000123", "TW1234567", null].map(isAutoCode), [true, false, false]);
  assert.deepEqual(friendCodeOf(passUrl("TW1234567-1")), { code: "TW1234567-1" });
  assert.deepEqual(friendCodeOf("https://learn.hglobal1985.com/chat/TW1234567"), { code: "TW1234567" });
  assert.deepEqual(friendCodeOf("https://learn.hglobal1985.com/chat/add?c=ABCDEFGH23"), { short: "ABCDEFGH23" });
  assert.equal(friendCodeOf("https://bad.example/TW1234567"), null);
});
