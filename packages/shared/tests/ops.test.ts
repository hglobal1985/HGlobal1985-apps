/** 網站健康的純計算（src/ops.ts）。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { boxMs, deviceText, everyText, isSpeed, mishapLine, SPEED_GOAL, speedAt, speedBox, speedLine, speedState, worst } from "../src/ops.ts";

test("速度：放進格子再算回來，誤差在一成以內；頭尾有上下限", () => {
  for (const ms of [60, 240, 900, 1800, 4000, 12_000]) assert.ok(Math.abs(boxMs(speedBox(ms)) - ms) / ms < 0.1, String(ms));
  assert.equal(speedBox(1), 0);
  assert.equal(speedBox(999_999), 40);
  const boxes = [1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 8000, 8000].map((ms) => ({ b: speedBox(ms), n: 1 }));
  assert.equal(speedAt(boxes, 0.5), 1);
  assert.ok(speedAt(boxes, 0.9)! > 7);
  assert.equal(speedAt([], 0.5), null);
});
test("一條速度線：今天的人太少就用三天的；每一天都有一格，沒有人的那天是空的", () => {
  const few = speedLine("open", [{ day: "2026-12-25", b: speedBox(9000), n: 3 }, { day: "2026-12-24", b: speedBox(1000), n: 50 }], "2026-12-25", 7);
  assert.equal(few.half, 1);
  assert.equal(few.state, "ok");
  assert.equal(few.days.length, 7);
  assert.equal(few.days[0]!.half, null);
  assert.equal(few.days[6]!.n, 3);
  const many = speedLine("open", [{ day: "2026-12-25", b: speedBox(9000), n: 30 }, { day: "2026-12-24", b: speedBox(1000), n: 50 }], "2026-12-25", 7);
  assert.equal(many.state, "bad");
  assert.equal(speedLine("play", [], "2026-12-25").state, "unknown");
  assert.deepEqual([0.2, 0.3, 1].map((s) => speedState("page", s)), ["ok", "warn", "bad"]);
  assert.ok(Object.values(SPEED_GOAL).every(([good, slow]) => good < slow));
});
test("只數次數的：同一天加起來，沒發生的那天是 0", () => {
  const m = mishapLine("offline", [{ day: "2026-12-25", n: 2 }, { day: "2026-12-25", n: 1 }, { day: "2026-12-23", n: 4 }, { day: "2026-11-01", n: 9 }], "2026-12-25", 3);
  assert.deepEqual(m, { kind: "offline", n: 7, days: [{ day: "2026-12-23", n: 4 }, { day: "2026-12-24", n: 0 }, { day: "2026-12-25", n: 3 }] });
  assert.deepEqual(["yt", "saved", "hasOwnProperty", 3].map(isSpeed), [true, true, false, false]);
});
test("排程多久一次寫成中文；裝置寫成看得懂的", () => {
  assert.deepEqual(["10m", "1h", "daily@4:10", "weekly@0-03:00", "monthly@1-4:00"].map(everyText), ["每 10 分鐘", "每小時", "每天 04:10", "每週日 03:00", "每月 1 日 04:00"]);
  assert.equal(deviceText("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605 Mobile/15E Safari Line/14.1"), "iPhone・LINE");
  assert.equal(deviceText("Mozilla/5.0 (Linux; Android 14; Pixel) AppleWebKit/537 Chrome/130 Mobile Safari/537"), "安卓手機・Chrome");
  assert.equal(deviceText(""), "");
  assert.equal(worst(["ok", "warn", "unknown"]), "warn");
  assert.equal(worst([]), "ok");
});
