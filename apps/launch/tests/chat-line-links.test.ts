import { test } from "node:test";
import assert from "node:assert/strict";
import { lineLinksOnly } from "../src/core/chat-line.ts";

test("LINE助理只留上傳成功的網址（杜杜龍 2026-12-18）", () => {
  const at = "2026-12-18T00:00:00Z";
  const out = lineLinksOnly([
    { dir: "in", body: "測試", at },
    { dir: "out", body: "這個LINE是機器人，只有提供檔案儲存備份的功能", at },
    { dir: "in", body: "[照片]", at },
    { dir: "out", body: "按此開啟檔案 👉 https://learn.hglobal1985.com/TW9475831/2026-yx4", at },
    { dir: "out", body: "✅ 已上傳成功", at },
    { dir: "out", body: "A https://a.example/x 和 https://b.example/y。", at },
  ]);
  assert.deepEqual(out.map((r) => r.body), ["https://learn.hglobal1985.com/TW9475831/2026-yx4", "https://a.example/x\nhttps://b.example/y"]);
});
