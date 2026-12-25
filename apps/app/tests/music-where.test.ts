import assert from "node:assert/strict";
import { test } from "node:test";
import { isQuiet } from "../src/shell/music-where.ts";

test("背景音樂不放的地方：短影音、聊天室、管理中心、編輯課程、聽課模式", () => {
  for (const p of ["/", "/reel/013/a/3", "/chat/123", "/chat/add", "/admin", "/admin/music", "/studio/12", "/gate", "/listen"]) assert.equal(isQuiet(p), true, p);
  for (const p of ["/home", "/find", "/chat", "/me", "/me/settings", "/course/12", "/013/new-001", "/reels-of-mine", "/rank", "/center/013"]) assert.equal(isQuiet(p), false, p);
});
