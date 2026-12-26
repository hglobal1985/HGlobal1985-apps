/** 後台「課程檔案下載」的純計算：格式說明、圖示、短網址。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { emojiOf, EMOJIS, factsOf, formats, pathOf, slugOf, tabOf, whereOf } from "../src/features/admin/files/part.ts";

test("每一類收哪些檔案：從同一份表產生，聲音檔不在裡面", () => {
  assert.ok(formats("ppt").exts.includes(".pptx") && formats("ppt").links.includes("Canva"));
  assert.ok(formats("doc").exts.includes(".pdf") && formats("image").exts.includes(".heic"));
  assert.ok(formats("video").links.includes("YouTube 影片") && formats("other").exts.includes(".zip"));
  const all = (["video", "ppt", "doc", "image", "other"] as const).flatMap((t) => formats(t).exts);
  assert.equal(new Set(all).size, all.length, "一種副檔名只在一類");
  assert.ok(!all.includes(".mp3"));
});
test("圖示只留一個表情符號；短網址邊打邊整理", () => {
  assert.deepEqual(["🌿", "🌿💄", "字", "a👨‍👩‍👧", ""].map(emojiOf), ["🌿", "💄", "", "👨‍👩‍👧", ""]);
  assert.ok(EMOJIS.every((x) => emojiOf(x) === x));
  assert.deepEqual(["OPP", "my Page_1", "中文abc", "a".repeat(40)].map(slugOf), ["opp", "my-page-1", "abc", "a".repeat(30)]);
});
test("一個檔案寫成一行；課程裡的到那一堂，直接放進來的到檔案頁；網址上的分頁不認得就看總覽", () => {
  assert.equal(factsOf({ kind: "pdf", seconds: 0, size: 2 * 1024 ** 2, pages: 12 }), "PDF・12 頁・2 MB");
  assert.equal(factsOf({ kind: "video", seconds: 75, size: 0 }), "影片檔・1:15");
  const f = { id: "a1", from: "own" } as Parameters<typeof pathOf>[0];
  assert.deepEqual([pathOf(f), whereOf(f)], ["/f/a1", "直接放進來的"]);
  const l = { ...f, from: "course" as const, lesson: { id: "l", title: "第一堂", course: "產品學", path: "/course/產品學/1" } };
  assert.deepEqual([pathOf(l), whereOf(l)], ["/course/產品學/1", "《產品學》第一堂"]);
  assert.deepEqual(["tags", "x", undefined].map(tabOf), ["tags", "all", "all"]);
});
