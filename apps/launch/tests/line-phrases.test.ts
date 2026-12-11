import assert from "node:assert/strict";
import { test } from "node:test";
import { GREET, INFO_THANKS, INFO_WISH, OK_PRAISE, OK_WISH, RETRY_INVITE, RETRY_WISH, politeReply } from "../src/line-phrases.ts";

test("LINE 回覆詞庫：數量夠多、沒有重複、一律正面表述（杜杜龍 2026-12-12）", () => {
  const all = { GREET, OK_PRAISE, OK_WISH, INFO_THANKS, INFO_WISH, RETRY_INVITE, RETRY_WISH };
  for (const [name, list] of Object.entries(all)) {
    assert.equal(new Set(list).size, list.length, `${name} 有重複的句子`);
    for (const t of list) assert.doesNotMatch(t, /辛苦|抱歉|不便|不好意思|麻煩|對不起|失敗|可惜|遺憾|困擾|打擾/, `${name}「${t}」不是正面表述`);
  }
  assert.ok(GREET.length >= 55, "問候語至少 55 種");
  assert.ok(OK_PRAISE.length * OK_WISH.length >= 80, "存好了的結尾至少 80 種組合");
  assert.ok(INFO_THANKS.length * INFO_WISH.length >= 30, "重複／處理中的結尾至少 30 種組合");
  assert.ok(RETRY_INVITE.length * RETRY_WISH.length >= 20, "沒存成功的結尾至少 20 種組合");
  assert.match(politeReply("王小明 白金", "✅ 照片已存進你的Line儲存櫃。"), /^王小明 白金 .+！\n\n✅ 照片已存進你的Line儲存櫃。\n\n.+/);
  assert.match(politeReply("", "⚠️ 照片沒有存成功：檔案太大"), /^⚠️ 照片沒有存成功：檔案太大\n\n.+/);
});
