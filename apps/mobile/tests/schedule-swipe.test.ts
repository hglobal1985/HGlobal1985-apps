// 課表縮圖「點一下放大／左右滑換月份」的測試（杜杜龍 2026-12-18 回報：手機上點到課表圖就跳到上一個月）。
import { test } from "node:test";
import assert from "node:assert/strict";
import { SWIPE_MIN, swipeSide, touchPoint } from "../src/features/courses/schedule-swipe.ts";

test("讀手指位置：App 版事件本身有位置", () => {
  assert.deepEqual(touchPoint({ pageX: 10, pageY: 20 }), { x: 10, y: 20 });
});

test("讀手指位置：手機網頁版要從 changedTouches／touches 讀（事件本身沒有 pageX）", () => {
  // 手指按下：touches 與 changedTouches 都有。
  assert.deepEqual(touchPoint({ touches: [{ pageX: 5, pageY: 6 }], changedTouches: [{ pageX: 5, pageY: 6 }] }), { x: 5, y: 6 });
  // 手指離開：touches 是空的，只有 changedTouches 有。
  assert.deepEqual(touchPoint({ touches: [], changedTouches: [{ pageX: 7, pageY: 8 }] }), { x: 7, y: 8 });
});

test("讀手指位置：讀不到就是 null，不可以變成奇怪的數字", () => {
  assert.equal(touchPoint({}), null);
  assert.equal(touchPoint(null), null);
  assert.equal(touchPoint({ touches: [], changedTouches: [] }), null);
  assert.equal(touchPoint({ pageX: Number.NaN, pageY: 1 }), null);
});

test("點一下（手指幾乎沒動）不算滑動，不會換月份", () => {
  assert.equal(swipeSide({ x: 100, y: 100 }, { x: 100, y: 100 }), null);
  assert.equal(swipeSide({ x: 100, y: 100 }, { x: 112, y: 96 }), null);
  assert.equal(swipeSide({ x: 100, y: 100 }, { x: 100 + SWIPE_MIN - 1, y: 100 }), null);
});

test("讀不到位置一律不算滑動（這就是原本點一下就跳到上一個月的原因）", () => {
  assert.equal(swipeSide(null, null), null);
  assert.equal(swipeSide({ x: 1, y: 1 }, null), null);
  assert.equal(swipeSide(null, { x: 1, y: 1 }), null);
  // 原本的錯誤情境：網頁版事件直接讀 pageX 讀不到 → 現在整個當成沒有滑動。
  assert.equal(swipeSide(touchPoint({ touches: [] }), touchPoint({ touches: [] })), null);
});

test("左右滑夠遠才換月份，方向分得出來", () => {
  assert.equal(swipeSide({ x: 100, y: 100 }, { x: 100 + SWIPE_MIN, y: 100 }), "right");
  assert.equal(swipeSide({ x: 200, y: 100 }, { x: 120, y: 110 }), "left");
});

test("上下捲動頁面不會誤換月份", () => {
  assert.equal(swipeSide({ x: 100, y: 100 }, { x: 105, y: 400 }), null);
  // 斜著滑、直向比較多也不算。
  assert.equal(swipeSide({ x: 100, y: 100 }, { x: 160, y: 200 }), null);
});
