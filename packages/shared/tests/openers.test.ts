/** 開場短影音：隨機截一段、從安靜的地方開始、縮成 720p 的大小、費用。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { OPENER_HUSH, OPENER_SECONDS, openerClash, openerCost, openerEnd, openerQuiet, openerRandom, openerSay, openerSize, openerStarts, openerVideo, openerWhole } from "../src/openers.ts";

test("60 秒以內整支都放；比較長的才截 50 秒", () => {
  // 存成 60 秒、量出來多一點點的，也是整支放。
  for (const long of [12, 58, 60, 60.03, 60.9]) assert.deepEqual([openerWhole(long), openerEnd(long, 0)], [true, long]);
  assert.equal(openerWhole(62), false);
  assert.equal(openerEnd(4320, 2135), 2185);
  assert.equal(openerEnd(70, 40), 70);
});
test("一支影片截兩段：不重疊、離得遠、避開頭尾；放不下兩段的、只剩一格的只截一段；60 秒以內整支放", () => {
  // 找安靜的地方時，每一段還會前後移最多 4 秒：移了也不可以重疊、不可以超過影片。
  for (const long of [121, 180, 240, 300, 4320]) {
    const seen = new Set<string>();
    for (let i = 0; i < 300; i++) {
      const [a, b, more] = openerStarts(long) as [number, number, undefined];
      assert.equal(more, undefined);
      assert.ok(b - a >= OPENER_SECONDS + OPENER_HUSH.near * 2, `${long} 秒：${a} 和 ${b} 太近`);
      assert.ok(a >= 5 && b + OPENER_SECONDS <= long - 5, `${long} 秒：${a}、${b} 太靠近頭尾`);
      seen.add(`${a}・${b}`);
    }
    if (long > 121) assert.ok(seen.size > 100, `${long} 秒：每次都一樣`);
  }
  for (const long of [62, 90, 119]) assert.equal(openerStarts(long).length, 1, `${long} 秒放不下兩段`);
  assert.equal(openerStarts(300, 1).length, 1, "只剩一格");
  assert.deepEqual([openerStarts(60.03), openerStarts(12)], [[0], [0]]);
  assert.deepEqual([openerClash(10, 59.9), openerClash(60, 10), openerClash(200, 10)], [true, false, false]);
});
test("換一段：避開頭尾、和現在這一段不一樣、不和另一段重疊、不會超過影片", () => {
  for (const long of [62, 75, 120, 240, 420, 4320, 11_000]) {
    let now: number | undefined;
    for (let i = 0; i < 300; i++) {
      const next = openerRandom(long, { now });
      assert.ok(next >= 0 && next + OPENER_SECONDS <= long, `${long} 秒的影片挑到 ${next}`);
      if (long >= 120) assert.ok(next >= 5 && next + OPENER_SECONDS <= long - 5, `${long} 秒的影片，${next} 太靠近頭尾`);
      if (long >= 120 && now !== undefined) assert.ok(Math.abs(next - now) >= 5, `${long} 秒的影片，${now} 換到 ${next} 幾乎一樣`);
      now = next;
    }
  }
  for (const long of [130, 180, 300, 4320]) {
    let [a, b] = openerStarts(long) as [number, number];
    for (let i = 0; i < 300; i++) {
      if (i % 2) a = openerRandom(long, { now: a, other: b });
      else b = openerRandom(long, { now: b, other: a });
      assert.ok(Math.abs(a - b) >= OPENER_SECONDS + OPENER_HUSH.near, `${long} 秒：換成 ${a}、${b} 會重疊`);
      assert.ok(Math.min(a, b) >= 0 && Math.max(a, b) + OPENER_SECONDS <= long);
    }
  }
  assert.equal(openerRandom(40), 0);
  assert.equal(openerRandom(4320, { now: 100, rand: () => 0 }) > 0, true, "一直抽到同一格也要換得掉");
  assert.equal(openerRandom(125, { now: 5, other: 37 }), 5, "另一段在正中間，沒有別的地方可以換：留在原地");
});
test("從哪支影片截的：同一支的兩段認得出來", () => {
  assert.equal(openerVideo("健康講座（上）.mp4（從 1:12 開始）"), "健康講座（上）.mp4");
  assert.equal(openerVideo("健康講座（上）.mp4（從 3:40 開始，沒有聲音）"), "健康講座（上）.mp4");
  assert.equal(openerVideo("片頭.mov（整支）"), "片頭.mov");
  assert.equal(openerVideo(""), "");
});
test("從安靜的地方開始：不會從一句話中間開始；沒聲音、都是音樂就照原本的位置", () => {
  const { near, step } = OPENER_HUSH;
  /** 前後 4 秒的聲音：講話 0.2 左右，gaps 裡面是停頓。 */
  const talk = (gaps: [number, number][], low = 0.004, high = 0.2) => Array.from({ length: (near * 2) / step }, (_, i) => (gaps.some(([a, z]) => i * step >= a && i * step < z) ? low : high * (0.7 + 0.3 * Math.sin(i * 1.7) ** 2)));
  const at = 100;
  const from = at - near;
  const one = openerQuiet(at, from, talk([[5.2, 5.7]]));
  assert.ok(one > from + 5.2 && one < from + 5.7, `停頓在 101.2～101.7，從 ${one} 開始`);
  const two = openerQuiet(at, from, talk([[0.5, 1.2], [3.1, 3.6], [7, 7.8]]));
  assert.ok(two > from + 3.1 && two < from + 3.6, `有好幾個停頓：挑最近的，從 ${two} 開始`);
  assert.equal(openerQuiet(at, from, talk([])), at, "一直都有聲音（音樂）");
  assert.equal(openerQuiet(at, from, talk([[3, 5]], 0.12)), at, "音樂稍微小聲一點不算安靜");
  assert.equal(openerQuiet(at, from, talk([[2, 2.1]])), at, "字和字之間的一瞬間不算停頓");
  assert.equal(openerQuiet(at, from, talk([[0, 8]], 0)), at, "整段都沒聲音");
  assert.equal(openerQuiet(at, from, []), at);
  assert.equal(openerQuiet(0, 0, [0.2, 0.2]), 0, "太短量不出來");
  const loudNoise = talk([[4.5, 5]]);
  loudNoise[3] = 0.95;
  assert.ok(Math.abs(openerQuiet(at, from, loudNoise) - 100.75) < 0.2, "一聲咳嗽不影響");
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
  assert.equal(openerSay(3), "還可以放 7 支");
  assert.equal(openerSay(10), "放好了");
  assert.equal(openerCost(0), "0 元");
  assert.equal(openerCost(1.4e9), "不到 1 元");
  assert.equal(openerCost(10e9), "約 6 元", "2027 年起的價格");
});
