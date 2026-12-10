import assert from "node:assert/strict";
import { test } from "node:test";
import { uniqueMinutes } from "../src/features/courses/unique-minutes.ts";

const L = (m: number, k?: number, s?: number | null, e?: number | null) => ({ minutes: m, mediaKey: k, start: s ?? null, end: e ?? null }) as never;

test("區塊總時間：同一支影片（同一個網址）只算一次，重疊的時間段合併（杜杜龍 2026-12-10）", () => {
  // 高雄場實際資料：4 段＋完整版（同一支影片）→ 只算完整版 2031～9657 秒＝128 分（原本誤算成 211 分＝3 小時 31 分）
  assert.equal(uniqueMinutes([L(28, 1, 5971, 7621), L(31, 1, 7662, 9511), L(18, 1, 3200, 4261), L(6, 1, 4269, 4577), L(128, 1, 2031, 9657)]), 128);
  // 不重疊的片段照加；不同影片照加；沒有網址的照加
  assert.equal(uniqueMinutes([L(10, 1, 0, 600), L(10, 1, 600, 1200), L(5, 2), L(3)]), 28);
  // 同一支整支影片放兩次只算一次
  assert.equal(uniqueMinutes([L(30, 3), L(30, 3)]), 30);
});
