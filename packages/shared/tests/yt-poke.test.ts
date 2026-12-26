/** YouTube 在 iPhone 上「答應了卻不動」：什麼時候催、催幾次、什麼時候停。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { againIn, appleWeb, pokeIn, poker, POKES } from "../src/watch/yt-poke.ts";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
const CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const PIXEL = "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";
const LINE = `${IPHONE.replace(" Version/26.0", "")} Line/15.0.0`;

test("只有蘋果的瀏覽器要催：iPhone 上的每一種、平板、Mac 的 Safari", () => {
  assert.ok(appleWeb(IPHONE, 5) && appleWeb(LINE, 5) && appleWeb(MAC, 0));
  assert.ok(appleWeb(MAC, 5), "平板會說自己是 Mac");
  assert.ok(!appleWeb(CHROME, 0) && !appleWeb(PIXEL, 5));
});
test("資料來了還沒動：很快就催；播到一半等資料：不急；在播、播完了：不催", () => {
  assert.ok(pokeIn(3, false) <= 150);
  assert.ok(pokeIn(3, true) >= 2000);
  assert.equal(pokeIn(1, true), 0);
  assert.equal(pokeIn(0, true), 0);
  assert.ok(pokeIn(-1, false) > 0 && pokeIn(2, false) > 0 && pokeIn(5, false) > 0);
});
test("載好了停在那裡的：讓它自己動，不要太早催（催了反而重來）", () => {
  assert.ok(pokeIn(3, false, true) >= 400 && pokeIn(2, false, true) >= 400);
});
test("催過以後至少等 0.8 秒：慢的要 0.5 秒才會動，不可以又把它停掉", () => {
  for (let i = 2; i <= POKES; i++) assert.ok(againIn(i) >= againIn(i - 1));
  assert.ok(againIn(1) >= 800);
});
test("全部催完大約 10 秒：網路慢的也等得到", () => {
  let all = 0;
  for (let i = 1; i <= POKES; i++) all += againIn(i);
  assert.ok(all > 7000 && all < 12_000, `一共 ${all}`);
});

/** 用假的時鐘：幾毫秒的時候送了什麼。 */
function play(t: { mock: { timers: { enable(o: { apis: ["setTimeout"] }): void; tick(ms: number): void } } }, on: boolean, movesAt: number, ms: number) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let at = 0;
  const sent: [number, string][] = [];
  const p = poker(on, () => at >= movesAt, (f) => sent.push([at, f]));
  p.in(120);
  for (; at < ms; at += 10) t.mock.timers.tick(10);
  return sent;
}
test("催＝先停、馬上再播；動了就不再催", (t) => {
  const got = play(t, true, 1100, 5000);
  assert.deepEqual(got.map((x) => x[1]), ["pauseVideo", "playVideo", "pauseVideo", "playVideo"]);
  assert.ok(got[0]![0] <= 130 && got[2]![0] >= 1000 && got[2]![0] <= 1050, JSON.stringify(got));
});
test("一直不動：到了次數就停，不會沒完沒了", (t) => {
  assert.equal(play(t, true, Infinity, 60_000).length, POKES * 2);
});
test("安卓不催", (t) => assert.equal(play(t, false, Infinity, 5000).length, 0));
