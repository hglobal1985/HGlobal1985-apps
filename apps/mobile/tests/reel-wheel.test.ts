import assert from "node:assert/strict";
import { test } from "node:test";
import { newWheelGate, wheelStep } from "../src/features/reels/reel-wheel-step.ts";

const run = (events: [number, number][]) => {
  const g = newWheelGate();
  return events.map(([t, dy]) => wheelStep(g, dy, t)).filter(Boolean);
};
test("短影音滾輪：用力一滾連續好幾格、越滾越快，都只換一支", () => {
  assert.deepEqual(run([[0, 100], [40, 200], [80, 400], [120, 400], [300, 300], [480, 100], [660, 100], [850, 100]]), [1]);
});
test("短影音滾輪：觸控板慣性拖很久也只換一支；停下來再滑才換下一支", () => {
  const inertia: [number, number][] = Array.from({ length: 90 }, (_, i) => [i * 16, Math.max(1, 60 - i)]);
  assert.deepEqual(run(inertia), [1]);
  assert.deepEqual(run([...inertia, [1900, 60], [1916, 50]]), [1, 1]);
});
test("短影音滾輪：一格一格慢慢滾＝每格一支；往回滾＝上一支；輕輕碰到不動", () => {
  assert.deepEqual(run([[0, 100], [700, 100], [1400, -100]]), [1, 1, -1]);
  assert.deepEqual(run([[0, 2], [16, 2]]), []);
});
