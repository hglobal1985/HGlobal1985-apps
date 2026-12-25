/** 開場短影音：自動挑中間、隨機換一段、縮成 720p 的大小、費用。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { OPENER_SECONDS, openerCost, openerEnd, openerMiddle, openerRandom, openerSay, openerSize } from "../src/openers.ts";

test("自動挑正中間；短的整支都放", () => {
  assert.equal(openerMiddle(4320), 2135);
  assert.equal(openerEnd(4320, 2135), 2185);
  assert.equal(openerMiddle(58), 0);
  assert.equal(openerEnd(58, 0), 58);
  assert.equal(openerEnd(70, 40), 70);
});
test("隨機換一段：避開頭尾、和現在這一段不一樣、不會超過影片", () => {
  for (const long of [61, 75, 120, 420, 4320, 11_000]) {
    let now = openerMiddle(long);
    for (let i = 0; i < 300; i++) {
      const next = openerRandom(long, now);
      assert.ok(next >= 0 && next + OPENER_SECONDS <= long, `${long} 秒的影片挑到 ${next}`);
      if (long >= 120) assert.ok(Math.abs(next - now) >= 5, `${long} 秒的影片，${now} 換到 ${next} 幾乎一樣`);
      now = next;
    }
  }
  assert.equal(openerRandom(40, 0), 0);
  assert.equal(openerRandom(4320, 100, () => 0) > 0, true, "一直抽到同一格也要換得掉");
});
test("縮成短邊 720、寬高都是偶數；小的不放大", () => {
  assert.deepEqual(openerSize(1920, 1080), { width: 1280, height: 720 });
  assert.deepEqual(openerSize(1080, 1920), { width: 720, height: 1280 });
  assert.deepEqual(openerSize(3840, 2160), { width: 1280, height: 720 });
  assert.deepEqual(openerSize(641, 361), { width: 642, height: 362 });
  assert.deepEqual(openerSize(1170, 2532), { width: 720, height: 1558 });
});
test("給人看的字", () => {
  assert.equal(openerSay(0), "還沒放");
  assert.equal(openerSay(3), "還可以放 2 支");
  assert.equal(openerSay(5), "放好了");
  assert.equal(openerCost(0), "0 元");
  assert.equal(openerCost(1.4e9), "不到 1 元");
  assert.equal(openerCost(10e9), "約 5 元");
});
