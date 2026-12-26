/** 播放器留幾個、滿了先讓出哪一個。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { AHEAD, FAR, rank, roomOf } from "../run/player/near.ts";

test("要緊的順序：下一支、再下一支、剛離開的、提早叫醒的 YouTube，其他不留", () => {
  const list = [1, 2, -1, 3, 6].map((d) => rank(d, 1, true));
  assert.deepEqual([...list].sort((a, b) => a - b), list);
  assert.ok(list.every((x) => x < FAR));
  for (const d of [-2, 0, 7, 20]) assert.equal(rank(d, 1, true), FAR, String(d));
  assert.equal(rank(3, 1, false), FAR, "自己主機的影片開得快，不用提早叫醒");
  assert.equal(AHEAD, 2);
});
test("往回滑：前面兩支要緊，後面只留一支", () => {
  assert.ok(rank(-1, -1, true) < rank(-2, -1, true) && rank(-2, -1, true) < rank(1, -1, true));
  assert.equal(rank(2, -1, false), FAR);
});
test("新的 iPhone 留四個；舊的、記憶體小的、省流量的只留兩個", () => {
  assert.equal(roomOf({ ios: true, modern: true }), 4);
  assert.equal(roomOf({ ios: true, modern: false }), 2);
  assert.equal(roomOf({ ios: false, modern: false, gb: 8 }), 4);
  assert.equal(roomOf({ ios: false, modern: false, gb: 4 }), 3);
  assert.equal(roomOf({ ios: false, modern: false, gb: 2 }), 2);
  assert.equal(roomOf({ ios: false, modern: false }), 3, "不說記憶體多大的瀏覽器");
  assert.equal(roomOf({ ios: true, modern: true, save: true }), 2);
});
test("連續快滑：後面準備三支，剛離開的先不留", () => {
  const list = [1, 2, 3].map((d) => rank(d, 1, true, true));
  assert.deepEqual(list, [0, 1, 2]);
  assert.equal(rank(-1, 1, true, true), FAR);
  assert.ok(rank(-3, -1, false, true) < FAR, "往回滑也一樣");
});
