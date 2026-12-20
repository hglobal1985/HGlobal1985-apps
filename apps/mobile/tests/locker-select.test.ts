import assert from "node:assert/strict";
import { test } from "node:test";
import { chunks, commonFolder, getLockerClip, onLockerClip, pasteState, setLockerClip, shareLines, BATCH_MAX } from "../src/features/locker/locker-select.ts";
import { allPicked, keepKnown, pickAll, toggleId } from "../../../packages/ui/src/lib/select-set.ts";

// 杜杜龍 2026-12-18：儲存櫃長按縮圖進入多選編輯——勾選、全選、剪下貼上、分批的計算。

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

test("分批：一次最多 200 個", () => {
  const ids = Array.from({ length: 450 }, (_, i) => `i${i}`);
  const parts = chunks(ids);
  assert.deepEqual(parts.map((p) => p.length), [BATCH_MAX, BATCH_MAX, 50]);
  assert.deepEqual(parts.flat(), ids);
  assert.deepEqual(chunks([]), []);
});

test("是不是都在同一個資料夾", () => {
  assert.equal(commonFolder([]), null);
  assert.equal(commonFolder([{ folderId: "" }, { folderId: "" }]), "");
  assert.equal(commonFolder([{ folderId: "f1" }, { folderId: "" }]), null);
});

test("剪下貼上：只在同一個儲存櫃顯示；本來就在這個資料夾＝不能貼；清掉會通知畫面", () => {
  let n = 0;
  const off = onLockerClip(() => n++);
  assert.equal(pasteState(getLockerClip(), "me", ""), "none");
  setLockerClip({ owner: "me", ids: ["a", "b"], folders: ["f1", "f1"] });
  assert.equal(n, 1);
  assert.equal(pasteState(getLockerClip(), "me", "f1"), "same");
  assert.equal(pasteState(getLockerClip(), "me", ""), "ok");
  assert.equal(pasteState(getLockerClip(), "other", ""), "none", "別人的儲存櫃不顯示");
  setLockerClip({ owner: "me", ids: ["a", "b"], folders: ["f1", ""] });
  assert.equal(pasteState(getLockerClip(), "me", "f1"), "ok", "有一個不在這裡就可以貼");
  setLockerClip({ owner: "me", ids: [], folders: [] });
  assert.equal(getLockerClip(), null, "沒有檔案＝清掉");
  off();
  setLockerClip(null);
  assert.equal(n, 3, "取消訂閱後不再通知");
});

test("一次分享好幾個：每個檔案名稱＋網址，文字檔不帶 .txt", () => {
  assert.equal(shareLines([{ name: "筆記.txt", url: "https://x/f/1" }, { name: "合照.jpg", url: "https://x/f/2" }]), "筆記\nhttps://x/f/1\n\n合照.jpg\nhttps://x/f/2");
});
