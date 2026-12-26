import assert from "node:assert/strict";
import { test } from "node:test";
import { isQuiet } from "../src/shell/music-where.ts";

test("背景音樂只有短影音、分享進來的第一個畫面、聽課模式不放；聊天和管理中心要一直播", () => {
  for (const p of ["/", "/reel/013/a/3", "/gate", "/listen"]) assert.equal(isQuiet(p), true, p);
  for (const p of ["/home", "/find", "/chat", "/chat/123", "/chat/add", "/admin", "/admin/music", "/studio/12", "/me", "/me/settings", "/course/12", "/013/new-001", "/reels-of-mine", "/rank", "/center/013"]) assert.equal(isQuiet(p), false, p);
});
