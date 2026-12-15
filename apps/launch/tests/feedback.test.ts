import assert from "node:assert/strict";
import { test } from "node:test";
import { feedbackInfo, feedbackPage } from "../src/routes/feedback.ts";
import { FEATURE_FLAGS, FEEDBACK_FLAG, NOTICE_TYPES } from "../src/contract.ts";

test("問題回報：頁面只留站內路徑", () => {
  assert.equal(feedbackPage("/course/abc?tab=1"), "/course/abc?tab=1");
  assert.equal(feedbackPage("https://evil.example/x"), "/");
  assert.equal(feedbackPage("//evil.example/x"), "/");
  assert.equal(feedbackPage(""), "/");
  assert.equal(feedbackPage(123), "/");
});

test("問題回報：自動附上的資料只留認得的欄位並限制長度", () => {
  const info = feedbackInfo({ ua: "x".repeat(500), viewport: "390x844", preview: true, token: "secret", mode: "elder", online: "yes" });
  assert.equal(info.ua?.length, 300);
  assert.equal(info.viewport, "390x844");
  assert.equal(info.preview, true);
  assert.equal(info.mode, "elder");
  assert.equal("token" in info, false);
  assert.equal("online" in info, false);
  assert.deepEqual(feedbackInfo(null), {});
});

test("問題回報：功能開關與通知種類都有登記", () => {
  assert.ok(FEATURE_FLAGS.some((f) => f.key === FEEDBACK_FLAG));
  assert.equal(NOTICE_TYPES.feedback.mail, "now");
});

test("問題回報：網頁打不開的備用回報鈕會插進每個網頁", async () => {
  const { withShareMeta } = await import("../src/og.ts");
  const html = withShareMeta("<html><head><title>x</title></head><body><div id=root></div></body></html>", { title: "t", description: "d", url: "https://x", image: "https://x/i.png" });
  assert.ok(html.includes("__hgAppReady"), "有備用回報鈕的程式");
  assert.ok(html.includes("/api/v2/feedback/stuck"));
  assert.ok(html.indexOf("__hgAppReady") < html.indexOf("</body>"));
});
