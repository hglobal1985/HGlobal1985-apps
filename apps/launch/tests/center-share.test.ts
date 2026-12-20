import { test } from "node:test";
import assert from "node:assert/strict";
import { centerShareMessage, DEFAULT_SHARE_SETTINGS } from "../src/contract.ts";
import { normalizeShare } from "../src/ui-config.ts";

test("中心頁分享文字（杜杜龍 2026-12-20）：App 邀請與 LINE 上架回覆同一個格式", () => {
  assert.equal(centerShareMessage(DEFAULT_SHARE_SETTINGS, "https://learn.hglobal1985.com/122", "新竹中心"), "新竹中心活動EDM與課表\n\n按此開啟網址 👉\nhttps://learn.hglobal1985.com/122");
  const s = normalizeShare({ centerShareLine: "的最新活動" });
  assert.equal(s.centerShareLine, "{中心}的最新活動", "沒寫 {中心} 自動補在最前面");
  assert.equal(normalizeShare({}).centerShareLine, DEFAULT_SHARE_SETTINGS.centerShareLine, "舊設定沒有這欄＝預設");
});
