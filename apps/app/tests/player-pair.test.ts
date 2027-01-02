/** iPad、iPhone 看 YouTube 時由聲音檔出聲（pair.ts）：秒數怎麼猜、差多少怎麼追。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { chase, guess } from "@/features/play/player/pair.ts";
import { playsOpus } from "@shared/opus.ts";

test("YouTube 的秒數晚到：照最近走得最前面的那一次算，跳過去就重新算", () => {
  const g = guess();
  g.at(10, 0, 1);
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.001, `${a} ${b}`);
  near(g.at(10.8, 1000, 1), 11); // 晚到 0.2 秒
  near(g.at(12, 2000, 1), 12);
  near(g.at(300, 2200, 1), 300);
  g.reset();
  near(g.at(50, 9000, 2), 50);
  near(g.at(51.9, 10000, 2), 52);
});
test("差一點點不動，差多一點慢慢追，差很多才跳", () => {
  assert.deepEqual([chase(0.1, false), chase(0.1, true), chase(-0.2, false), chase(0.03, true), chase(0.5, false)], [1, 0.95, 1.05, 1, "jump"]);
});
test("播不播得了 Opus：iPad 只認大寫開頭的、安卓認小寫的，兩種都算；都不認的才用原本的檔", () => {
  assert.equal(playsOpus((t) => (t.includes('"Opus"') ? "probably" : "")), true);
  assert.equal(playsOpus((t) => (t.includes('"opus"') ? "probably" : "")), true);
  assert.equal(playsOpus(() => ""), false);
});
