import assert from "node:assert/strict";
import { test } from "node:test";
import { addCells, CELLS, countCells, firstCells, NO_CELLS, readCells, shareCells, Walk, writeCells } from "../src/watch/cells.ts";

test("100 格：存進去、讀出來一樣；亂寫的當成沒看過", () => {
  const on = Array.from({ length: CELLS }, (_, i) => i % 3 === 0);
  assert.deepEqual(readCells(writeCells(on)), on);
  assert.equal(writeCells(on).length, 25);
  assert.equal(countCells(firstCells(37)), 37);
  assert.equal(readCells(firstCells(1))[0], true);
  for (const bad of ["", "zz", "f".repeat(26), "F".repeat(25)]) assert.equal(countCells(bad), 0);
});
test("100 格：真的播過才算，用拉的跳過去不算", () => {
  const w = new Walk(1000); // 一格 10 秒
  assert.equal(w.play(0, 4.9), false);
  assert.equal(w.play(4.9, 5.1), true, "播過半格就打勾");
  assert.equal(w.pct, 1);
  w.play(990, 1000); // 拉到最後看十秒
  assert.equal(w.pct, 2);
  w.play(0, 10); // 重看不會再加
  assert.equal(w.pct, 2);
  assert.equal(w.play(20, 20), false);
  assert.equal(w.play(30, 25), false, "往回跳不算");
});
test("100 格：看到一半離開，下次從那裡接著看，合起來是完整的", () => {
  for (const stop of [123.4, 455, 456, 700.1]) {
    const a = new Walk(1000);
    for (let t = 0; t < stop; t += 0.25) a.play(t, Math.min(stop, t + 0.25));
    const b = new Walk(1000, a.cells);
    for (let t = stop; t < 1000; t += 0.25) b.play(t, t + 0.25);
    assert.equal(b.pct, 100, `停在 ${stop}`);
  }
});
test("100 格：很短、很長、兩倍速都算得出來", () => {
  for (const [long, step] of [[8, 0.25], [30, 1], [5400, 2], [5400.7, 0.9]] as const) {
    const w = new Walk(long);
    for (let t = 0; t < long; t += step) w.play(t, t + step);
    assert.equal(w.pct, 100, `${long} 秒`);
  }
  assert.equal(new Walk(0).play(0, 100), false, "不知道多長的不算");
});
test("100 格：伺服器只收「來得及看」的格數", () => {
  assert.equal(countCells(addCells(NO_CELLS, firstCells(60), 10)), 10);
  assert.equal(countCells(addCells(firstCells(50), firstCells(60), 10)), 60);
  assert.equal(addCells(firstCells(50), firstCells(20)), firstCells(50), "少送的不會把以前的拿掉");
});
test("完整版和分段互相算：看過哪一段，另一種就打勾哪幾格；沒看到的不會多算", () => {
  const all = firstCells(CELLS);
  assert.equal(countCells(shareCells({ start: 0, long: 500, cells: all }, { start: 0, long: 1000 })), 50);
  assert.equal(countCells(shareCells({ start: 0, long: 1000, cells: firstCells(50) }, { start: 0, long: 500 })), 100);
  assert.equal(countCells(shareCells({ start: 0, long: 1000, cells: firstCells(50) }, { start: 500, long: 500 })), 0);
  assert.equal(countCells(shareCells({ start: 0, long: 0, cells: all }, { start: 0, long: 100 })), 0, "不知道多長的不算");
});
