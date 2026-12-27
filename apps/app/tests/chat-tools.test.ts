import assert from "node:assert/strict";
import { test } from "node:test";
import { tagLook } from "@/features/chat/tag-look.ts";

test("名單條的工具：系統分的不能移出，在別的分類裡的人一定在好友", () => {
  assert.deepEqual(tagLook("center", [], ["center"]), { on: true, why: "系統自動分類的，不能移出" });
  assert.deepEqual(tagLook("up", ["up"], []), { on: true });
  assert.deepEqual(tagLook("down", [], []), { on: false });
  assert.deepEqual(tagLook("friend", ["friend", "up"], []), { on: true });
  assert.equal(tagLook("friend", ["up"], []).on, true);
  assert.ok(tagLook("friend", [], ["center"]).why);
  assert.deepEqual(tagLook("friend", [], []), { on: false });
});
