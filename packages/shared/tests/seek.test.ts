import assert from "node:assert/strict";
import { test } from "node:test";
import { PAGES } from "../src/pages/index.ts";
import { oftenOrder, seekPages } from "../src/pages/seek.ts";

const first = (text: string) => seekPages(PAGES, text)[0]?.title;
test("打一兩個字就找到那一頁", () => {
  assert.ok(seekPages(PAGES, "縮圖").some((p) => p.title === "圖片畫質"));
  assert.equal(first("徽章"), "學習成就與徽章");
  assert.equal(first("備份"), "備份與還原");
  assert.equal(first("花費"), "雲端花費");
  assert.deepEqual(seekPages(PAGES, ""), []);
  assert.deepEqual(seekPages(PAGES, "火星上的船"), []);
});
test("直接講一句話也找得到", () => {
  assert.equal(first("我要改徽章的設定"), "學習成就與徽章");
  assert.equal(first("幫我看一下雲端花費，謝謝"), "雲端花費");
  assert.equal(first("這個月多花了多少錢"), "雲端花費");
});
test("分成兩個字找：兩個都要有", () => {
  assert.ok(seekPages(PAGES, "課表 上傳").some((p) => p.code === "schedule-remind"));
});
test("常用的排前面：最近用的比很久以前用很多次的前面", () => {
  const now = Date.parse("2026-12-26T00:00:00Z");
  const at = (days: number) => new Date(now - days * 86_400_000).toISOString();
  assert.deepEqual(oftenOrder([{ code: "old", n: 20, last_at: at(60) }, { code: "new", n: 3, last_at: at(1) }, { code: "top", n: 9, last_at: at(0) }], now), ["top", "new", "old"]);
});
