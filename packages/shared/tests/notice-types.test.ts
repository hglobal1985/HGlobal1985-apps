/** 鈴鐺那一頁移除以後（杜杜龍 2026-12-27），每一種通知都要在剛好一位 AI助理那裡看得到。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { HELPER_NAME, helperPath } from "../src/chat.ts";
import { helperOf, NOTICE_HELPERS, NOTICE_TYPES, noticeDef, type NoticeTypeDef } from "../src/notice-types/index.ts";
import { movedPath } from "../src/routes.ts";
import { titleOf } from "../src/titles.ts";

const types = Object.entries(NOTICE_TYPES as Record<string, NoticeTypeDef>);

test("留言類的歸網友留言、雲端檔案和 LINE 的歸 LINE，其他一律歸報名與審核", () => {
  for (const [k, d] of types) assert.equal(helperOf(k) === "comment", d.group === "comment", `「${d.label}」放錯人了`);
  assert.deepEqual(types.filter(([k]) => helperOf(k) === "line").map(([k]) => k), ["channel_new"]);
  for (const k of ["order", "task", "apply", "couple", "watch", "badge", "sub_new", "system"]) assert.equal(helperOf(k), "task", k);
});
test("沒有登記過的種類（以前搬過來的、會員中心新加的）也有人收", () => {
  assert.equal(noticeDef("以前的種類"), undefined);
  assert.equal(helperOf("以前的種類"), "task");
});
test("三位各有自己的一頁、標題和清單上的名字一樣；網址不會再被轉走", () => {
  for (const h of NOTICE_HELPERS) {
    assert.equal(titleOf(helperPath(h)), HELPER_NAME[h]);
    assert.equal(movedPath(helperPath(h)), null);
  }
});
