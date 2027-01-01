import assert from "node:assert/strict";
import { test } from "node:test";
import { prizeLine, tapLine, tapsCounted } from "../src/tap-board.ts";

test("扭蛋排行榜：報得比手指快的不算，一次最多六百下", () => {
  assert.deepEqual([tapsCounted(20, 6000), tapsCounted(500, 0), tapsCounted(500, 6000), tapsCounted(9999, 1e9), tapsCounted(-1, 1e9), tapsCounted("x", 1e9), tapsCounted(1.5, 1e9), tapsCounted(5, -100)], [20, 10, 110, 600, 0, 0, 0, 5]);
});
test("扭蛋上面那一條：還沒點、上榜、差幾下、上週得獎、前三名送幾次", () => {
  const me = { n: 1200, best: 30, place: 2, gap: 40 };
  assert.equal(tapLine({ n: 0, best: 0, place: 0, gap: 0 }, 0), "這週還沒點，點扭蛋就開始算");
  assert.equal(tapLine(me, 5), "這週點了 1,205 下，第 2 名，再 35 下追上前一名");
  assert.equal(tapLine(me, 50), "這週點了 1,250 下，第 2 名");
  assert.equal(tapLine({ n: 0, best: 0, place: 0, gap: 0 }, 0, { place: 2, n: 5 }), "上週第 2 名，已送你 5 次問 AI");
  assert.deepEqual([prizeLine([10, 5, 3]), prizeLine([0, 0, 0]), prizeLine([])], ["前三名送問 AI 10、5、3 次", "", ""]);
  assert.equal(tapLine({ n: 0, best: 0, place: 0, gap: 0 }, 3), "這週點了 3 下");
});
