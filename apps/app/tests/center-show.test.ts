/** 中心封面：直的三張並排、橫的一張、每一張都輪得到、接縫不重複。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { endless, fillsCell, planRound, tallPer, widePer } from "../src/features/centers/show-plan.ts";

const rolls = (seed: number) => () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647;

test("一輪：直的一頁三張、橫的一頁一張，不混在同一頁；每一張都出現", () => {
  const ratios = [0.75, 1.5, 0.7, 1.78, 0.56, 0.75, 1.33, 1];
  for (let s = 1; s < 30; s++) {
    const pages = planRound(ratios, 2.4, rolls(s));
    for (const p of pages) {
      const tall = ratios[p[0]!]! < 1.15;
      assert.equal(p.length, tall ? 3 : 1);
      assert.ok(p.every((i) => ratios[i]! < 1.15 === tall));
      assert.equal(new Set(p).size, p.length, "同一頁不可以有兩張一樣的");
    }
    assert.equal(new Set(pages.flat()).size, ratios.length);
  }
});
test("直的不到三張就有幾張放幾張；寬的螢幕多放；沒有照片也不會壞", () => {
  assert.deepEqual(planRound([0.7, 0.7], 2.4, rolls(3)).map((p) => p.length), [2]);
  assert.deepEqual([tallPer(2.4), tallPer(16 / 9), widePer(2.4), widePer(3), tallPer(4)], [3, 3, 1, 2, 5]);
  assert.deepEqual(endless([], 2.4)(), []);
});
test("一直播：下一輪重新打散，接縫的兩頁不會是同一張；順序每次不一樣", () => {
  const next = endless(Array.from({ length: 9 }, () => 1.5), 2.4, rolls(8));
  const seen = Array.from({ length: 90 }, () => next()[0]!);
  for (let i = 1; i < seen.length; i++) assert.notEqual(seen[i], seen[i - 1]);
  assert.notDeepEqual(seen.slice(0, 9), seen.slice(9, 18));
});

test("課程的封面：一打開先看到現在的橫式封面，之後每一張海報都輪得到；三張並排的直式海報填滿，只剩一張的整張放", () => {
  const next = endless([undefined, 0.71, 0.71, 0.71, 0.71], 16 / 9, rolls(4), 0);
  assert.deepEqual(next(), [0]);
  assert.deepEqual(new Set(Array.from({ length: 3 }, () => [...next()]).flat()), new Set([0, 1, 2, 3, 4]));
  assert.ok(fillsCell(0.71, 2.4 / 3) && fillsCell(0.71, 16 / 9 / 3) && fillsCell(0.71, 16 / 9 / 2));
  assert.ok(!fillsCell(0.71, 16 / 9), "一張直的放滿橫的框，會裁掉大半張");
});
