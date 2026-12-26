import assert from "node:assert/strict";
import { test } from "node:test";
import { allPicked, keepKnown, pickAll, toggleId } from "../../../packages/ui/src/lib/select-set.ts";

// 長按多選的勾選計算（packages/ui，杜杜龍 2026-12-18）。

test("勾選：點一下勾、再點一下取消，不改到原本那一份", () => {
  const a = new Set(["x"]);
  const b = toggleId(a, "y");
  assert.deepEqual([...b].sort(), ["x", "y"]);
  assert.deepEqual([...toggleId(b, "x")], ["y"]);
  assert.deepEqual([...a], ["x"], "原本那一份不變");
});

test("全選：沒全勾＝全部勾起來；已全勾＝全部取消；別的分類勾的留著", () => {
  const list = ["a", "b", "c"];
  assert.equal(allPicked(new Set(), []), false, "一個都沒列不算全選");
  let sel = pickAll(new Set(["z", "a"]), list);
  assert.deepEqual([...sel].sort(), ["a", "b", "c", "z"]);
  assert.equal(allPicked(sel, list), true);
  sel = pickAll(sel, list);
  assert.deepEqual([...sel], ["z"], "只取消列出來的，其他分類勾的還在");
});

test("重新讀取後：不存在的檔案從勾選拿掉；沒變就是同一份", () => {
  const sel = new Set(["a", "b"]);
  assert.equal(keepKnown(sel, () => true), sel);
  assert.deepEqual([...keepKnown(sel, (id) => id === "b")], ["b"]);
});
