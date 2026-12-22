import assert from "node:assert/strict";
import { test } from "node:test";
import { lastTab, rememberTab, tabKeyOf } from "../src/lib/nav-current.ts";

// 杜杜龍 2026-12-22：從「我」進到檔案介紹頁，主選單的「我」要維持亮著並顯示返回小箭頭。
const tabs = [
  { key: "learning", match: (p: string) => p === "/learning" },
  { key: "courses", match: (p: string) => p.startsWith("/course") },
];
test("檔案頁沿用進來的那個分頁；網址認得出來的照網址；直接打開分享連結的沒有", () => {
  assert.equal(tabKeyOf("/f/abc", tabs, null), null);
  assert.equal(tabKeyOf("/f/abc", tabs, "learning"), "learning");
  assert.equal(tabKeyOf("/course/1", tabs, "learning"), "courses");
  assert.equal(lastTab(), null);
  rememberTab("learning");
  assert.equal(lastTab(), "learning");
});
