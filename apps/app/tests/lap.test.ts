/** 播放器的純計算：學習時數怎麼算、沒送到的怎麼留、字幕是哪一句、畫面放哪裡。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { cueAt } from "@/features/play/player/cues.ts";
import { keepTodo, sentTodo, Steps, type Todo } from "@/features/play/player/lap.ts";
import { fitBox, smallBox, stageHeight } from "@/features/play/player/place.ts";
import { countCells } from "@shared/watch/cells.ts";

/** 從第 at 秒開始，每 0.25 秒報一次，播 n 秒（rate＝倍速）。回傳現在的時鐘。 */
function run(s: Steps, at: number, n: number, now: number, rate = 1): number {
  for (let t = 0.25; t <= n; t += 0.25) s.tick(at + t * rate, rate, now + t * 1000);
  return now + n * 1000;
}

test("學習時數：真的播過的格子才打勾，拉過去的不算", () => {
  const s = new Steps(100, 100, 1000, "", 0); // 影片的 100～1100 秒，一格 10 秒
  let now = run(s, 100, 60, 0);
  assert.equal(Math.round(s.sec), 60);
  assert.equal(s.walk.pct, 6);
  s.jump(1000, now); // 拉到後面
  assert.equal(s.walk.pct, 6);
  now = run(s, 1000, 30, now);
  assert.equal(s.walk.pct, 9);
  s.tick(300, 1, now + 250); // 沒有說要跳、位置卻差很多：也不算
  assert.equal(s.walk.pct, 9);
});
test("學習時數：2 倍速看一分鐘，時數是一分鐘、格子走兩分鐘", () => {
  const s = new Steps(0, 0, 1200, "", 0);
  run(s, 0, 60, 0, 2);
  assert.equal(Math.round(s.sec), 60);
  assert.equal(s.walk.pct, 10);
});
test("學習時數：手機睡著很久再醒來，中間不會被算成播過", () => {
  const s = new Steps(0, 0, 1000, "", 0);
  const now = run(s, 0, 10, 0);
  s.tick(10.2, 1, now + 3600_000);
  assert.ok(s.sec < 11);
});
test("播完：最後不到兩秒補上，整支看完是 100%", () => {
  const s = new Steps(0, 0, 100, "", 0);
  const now = run(s, 0, 98.75, 0);
  s.finish(100, now);
  assert.equal(s.walk.pct, 100);
});
test("沒送到的：同一筆合成一筆、換人登入分開記；送到了才拿掉", () => {
  const one = (x: Partial<Todo>): Todo => ({ lesson: "a", key: "k1", cells: "8".padEnd(25, "0"), pos: 5, long: 100, sec: 30, me: "m1", n: 1, ...x }) as Todo;
  const cells = new Steps(0, 0, 100, "", 0);
  run(cells, 0, 20, 0);
  const more = new Steps(0, 50, 100, "", 0);
  run(more, 50, 20, 0);
  const first = keepTodo([], one({ cells: cells.walk.cells }), "m1");
  const both = keepTodo(first, one({ cells: more.walk.cells, pos: 70, sec: 20, key: "k2" }), "m1");
  assert.equal(both.length, 1);
  assert.deepEqual([both[0]!.key, both[0]!.sec, both[0]!.pos, both[0]!.n], ["k1", 50, 70, 2]);
  assert.equal(countCells(both[0]!.cells), 40);
  assert.equal(keepTodo(both, one({}), "m2").length, 2);
  assert.deepEqual(sentTodo(both, first), both, "送出去以後又改過的要留著");
  assert.deepEqual(sentTodo(both, both), []);
});
test("字幕：現在是第幾句，句子中間的空檔不閃", () => {
  const cues = [{ s: 1, e: 3, t: "一" }, { s: 3.5, e: 5, t: "二" }, { s: 20, e: 22, t: "三" }];
  assert.deepEqual([0, 1, 3.2, 3.5, 6, 10, 21].map((t) => cueAt(cues, t)), [-1, 0, 0, 1, 1, -1, 2]);
});
test("畫面放哪裡：比例不變、直的影片放大、小視窗不超出畫面", () => {
  assert.deepEqual(fitBox(390, 219, 16 / 9), { w: 389, h: 219 });
  assert.deepEqual(fitBox(390, 500, 9 / 16), { w: 281, h: 500 });
  assert.equal(stageHeight(390, 844, null), 219);
  assert.equal(stageHeight(390, 844, 9 / 16), 523);
  assert.equal(stageHeight(844, 390, null), 218, "手機橫放時不可以整個蓋掉");
  const b = smallBox("mini", { w: 390, h: 844 }, 66, { x: 9999, y: -50 });
  assert.ok(b.x + b.w <= 390 && b.y >= 0);
});
