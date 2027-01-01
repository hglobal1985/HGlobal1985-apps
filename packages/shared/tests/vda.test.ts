import assert from "node:assert/strict";
import { test } from "node:test";
import { clockSec, VDA_ASK, vdaWhy, vdaWrong } from "../src/vda.ts";

test("時間：1:30、90、1:02:03 都看得懂；空白是 0；亂寫看不懂", () => {
  assert.deepEqual(["1:30", "90", "1:02:03", "", "abc", "1:99"].map(clockSec), [90, 90, 3723, 0, null, null]);
});
test("沒有用的參數寫原因，有用的才給選", () => {
  const a = { ...VDA_ASK, url: "https://www.youtube.com/watch?v=x" };
  assert.deepEqual(vdaWhy(a), { kbps: "", split: "選影片格式才有用" });
  assert.match(vdaWhy({ ...a, format: "m4a" }).kbps, /MP3/);
  assert.match(vdaWhy({ ...a, format: "1080" }).split, /只要某一段/);
  assert.equal(vdaWhy({ ...a, format: "1080", to: 30 }).split, "");
  assert.equal(vdaWrong({ ...a, from: 20, to: 10 }), "結束的時間要比開始晚");
});
