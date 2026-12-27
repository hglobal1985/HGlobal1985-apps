import assert from "node:assert/strict";
import { test } from "node:test";
import { askHere, askWhich } from "@/features/notices/push-when.ts";
import { browserOf, unblockSteps } from "@/features/notices/push-check.ts";

const base = { heal: "none", state: "off", turnedOff: false, askedLost: false, asked: false, inApp: false } as const;
test("還沒打開通知的每一台再問一次，以前自己關掉的也問；問過就不再問", () => {
  assert.equal(askWhich(base), "again");
  assert.equal(askWhich({ ...base, turnedOff: true }), "again");
  assert.equal(askWhich({ ...base, state: "denied" }), "again");
  assert.equal(askWhich({ ...base, state: "ios-needs-install" }), "again");
  assert.equal(askWhich({ ...base, asked: true }), null);
  assert.equal(askWhich({ ...base, asked: true, turnedOff: true }), null);
});
test("已經開著的、開不了的、還沒開放的、在別的 App 裡面的都不問", () => {
  for (const state of ["on", "unsupported", "not-ready"] as const) assert.equal(askWhich({ ...base, state }), null);
  assert.equal(askWhich({ ...base, state: "ios-needs-install", inApp: true }), null);
});
test("本來有開、被手機弄丟的：另外問一次；自己關掉的不算弄丟", () => {
  assert.equal(askWhich({ ...base, heal: "lost", asked: true }), "lost");
  assert.equal(askWhich({ ...base, heal: "lost", asked: true, askedLost: true }), null);
  assert.equal(askWhich({ ...base, heal: "lost", asked: true, turnedOff: true }), null);
});
test("只在首頁、找課、聊天、我的問", () => {
  for (const p of ["/home", "/find", "/chat", "/me"]) assert.equal(askHere(p), true, p);
  for (const p of ["/", "/reel/8", "/c/123", "/listen/3", "/gate", "/chat/12", "/me/join", "/admin", "/studio/1", "/line/bind"]) assert.equal(askHere(p), false, p);
});
test("被擋住的：每一種手機、瀏覽器都有步驟，寫的是那一種的位置", () => {
  const chrome = "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36";
  assert.equal(browserOf(chrome, false), "chrome");
  assert.equal(browserOf(chrome, true), "app");
  assert.equal(browserOf(`${chrome} EdgA/140.0`, false), "edge");
  assert.equal(browserOf(chrome.replace("Chrome/", "SamsungBrowser/28.0 Chrome/"), false), "samsung");
  assert.equal(browserOf("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15", false), "safari");
  for (const os of ["ios", "android", "desk"] as const) for (const b of ["app", "samsung", "edge", "firefox", "safari", "chrome"] as const) assert.ok(unblockSteps(os, b).length >= 2);
  assert.match(unblockSteps("ios", "app").join(), /設定.*通知/);
  assert.match(unblockSteps("android", "app").join(), /長按/);
  assert.match(unblockSteps("desk", "chrome").join(), /網址列/);
});
