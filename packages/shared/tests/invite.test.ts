import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanInvitePath, inviteCodeOf, withInvite } from "../src/invite.ts";

test("讓對方跟我綁定：網址後面加邀請碼，原本的參數和 # 都留著；統計時會拿掉，同一頁算同一個", () => {
  assert.equal(withInvite("https://x/013/5", null), "https://x/013/5");
  assert.equal(withInvite("https://x/013/5", "TW1234567"), "https://x/013/5?r=TW1234567");
  assert.equal(withInvite("https://x/013/5?3", "TW1234567-1"), "https://x/013/5?3&r=TW1234567-1");
  assert.equal(withInvite("https://x/a?t=3#b", "TW1234567"), "https://x/a?t=3&r=TW1234567#b");
  assert.equal(cleanInvitePath("/013/5?3&r=TW1234567"), "/013/5?3");
});
test("邀請碼就是會員編號；系統先配的代碼不拿來邀請", () => {
  assert.equal(inviteCodeOf({ code: "TW1234567" }), "TW1234567");
  assert.equal(inviteCodeOf({ code: "TW0123456" }), null);
  assert.equal(inviteCodeOf({ code: null }), null);
  assert.equal(inviteCodeOf(null), null);
});
