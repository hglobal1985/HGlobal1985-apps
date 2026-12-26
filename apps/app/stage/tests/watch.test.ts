/** 看門狗：卡住時什麼時候再叫、什麼時候重來、什麼時候請使用者點一下。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { look, newDog, progress, waits, type Bark, type Dog } from "../run/player/watch.ts";

/** 每 0.3 秒看一次，記下它做了什麼。 */
function run(d: Dog, from: number, to: number, o: { online?: boolean; hidden?: boolean; each?: (t: number) => void } = {}): [number, Bark["do"]][] {
  const out: [number, Bark["do"]][] = [];
  for (let t = from; t <= to; t += 300) {
    o.each?.(t);
    const b = look(d, t, o.online ?? true, o.hidden ?? false);
    if (b.do !== "none") out.push([t, b.do]);
  }
  return out;
}
test("有回應卻不動：叫兩次、重建一次、再不動就請使用者點", () => {
  const d = newDog(0);
  d.heard = true;
  const got = run(d, 0, 12_000, { each: () => (d.heard = true) });
  assert.deepEqual(got.map((x) => x[1]), ["nudge", "nudge", "rebuild", "nudge", "ask"]);
  assert.ok(got[2]![0] >= 4000 && got[2]![0] <= 4500, `重建在 ${got[2]![0]}`);
  assert.ok(got.at(-1)![0] <= 8000);
});
test("網路慢、還在下載：給它 8 秒，不要一直重來", () => {
  const got = run(newDog(0), 0, 7800);
  assert.deepEqual(got, []);
});
test("手機不准自己播（低耗電）：半秒就請使用者點一下", () => {
  const d = newDog(0);
  d.heard = d.denied = true;
  assert.deepEqual(run(d, 0, 3000)[0], [600, "ask"]);
});
test("正常在播：什麼都不做；中間等資料超過 0.8 秒才出現小瓢蟲", () => {
  const d = newDog(0);
  assert.deepEqual(run(d, 0, 30_000, { each: (t) => progress(d, t) }), []);
  waits(d, 30_000, true);
  assert.equal(look(d, 30_300, true, false).slow, false);
  assert.equal(look(d, 30_900, true, false).slow, true);
  waits(d, 31_000, false);
  progress(d, 31_000);
  assert.equal(look(d, 31_300, true, false).slow, false);
});
test("切到背景不算卡住", () => {
  assert.deepEqual(run(newDog(0), 0, 60_000, { hidden: true }), []);
});
test("斷網不算卡住；網路回來馬上重來", () => {
  const d = newDog(0);
  assert.deepEqual(run(d, 0, 30_000, { online: false }), []);
  assert.equal(look(d, 30_300, true, false).do, "rebuild");
});
test("從別的頁回來：1.2 秒內不出現瓢蟲，2 秒沒回應就重來", () => {
  const d = newDog(0, true);
  assert.equal(look(d, 900, true, false).slow, false);
  assert.equal(look(d, 1500, true, false).slow, true);
  assert.equal(look(d, 2100, true, false).do, "rebuild");
});
