import assert from "node:assert/strict";
import { test } from "node:test";
import { shownOffNotes } from "../../../packages/ui/src/lib/select-set.ts";
import { albumDeleteOff, albumReplaceOff, albumShareOff, ALBUM_SHARE_MAX, EDM_BOUND_TEXT } from "../../../packages/ui/src/features/courses/album-select.ts";

// 杜杜龍 2026-12-20：長按多選編輯工具列做成全站共用模組；中心 EDM 可以長按編輯，綁定課程的 EDM 不能刪。

test("工具列下方的小字原因：只列 showOff 的按鈕、同一句只寫一次、沒勾任何東西時不列", () => {
  const acts = [{ off: "甲" }, { off: "乙", showOff: true }, { off: "乙", showOff: true }, { showOff: true }];
  assert.deepEqual(shownOffNotes(2, acts), ["乙"]);
  assert.deepEqual(shownOffNotes(0, acts), []);
});

test("綁定課程的 EDM 不能刪：單張顯示和後端同一句原因", () => {
  assert.equal(albumDeleteOff([{ kind: "image", courseId: "c1" }]), EDM_BOUND_TEXT);
  assert.equal(EDM_BOUND_TEXT, "這張 EDM 已經綁定課程，無法刪除，只能更換照片");
});

test("沒綁課程的 EDM 可以刪；混選到綁定的就整批不能刪並說明有幾張", () => {
  assert.equal(albumDeleteOff([{ kind: "image" }, { kind: "image", courseId: null }]), undefined);
  const why = albumDeleteOff([{ kind: "image" }, { kind: "image", courseId: "c1" }, { kind: "image", courseId: "c2" }]);
  assert.match(why ?? "", /2 張 EDM 已經綁定課程，無法刪除/);
  assert.equal(albumDeleteOff([]), undefined);
});

test("分享／下載只給照片、一次最多 20 張；更換照片一次一張", () => {
  assert.equal(albumShareOff([{ kind: "image" }], "分享"), undefined);
  assert.match(albumShareOff([{ kind: "video" }], "分享") ?? "", /影片/);
  assert.match(albumShareOff(Array.from({ length: ALBUM_SHARE_MAX + 1 }, () => ({ kind: "image" as const })), "下載") ?? "", /最多下載 20 張/);
  assert.equal(albumReplaceOff([{ kind: "image", courseId: "c1" }]), undefined);
  assert.match(albumReplaceOff([{ kind: "image" }, { kind: "image" }]) ?? "", /一次只能更換一張/);
});
