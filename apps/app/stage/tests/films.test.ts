/** 微信影片（放在 NAS 上）：什麼時候算播不出來、要換下一支。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { giveUp } from "../run/films.ts";

const d = (o = {}) => ({ heard: false, moved: false, waiting: 0, denied: false, ...o });
const t = (now: number, o = {}) => ({ now, since: 0, last: 0, pin: false, wait: 3000, ...o });
test("一點資料都沒有來：三秒就換；剛剛才壞過一支的更快；分享連結指定的多等一下", () => {
  assert.deepEqual([2900, 3100].map((ms) => giveUp(d(), t(ms))), [false, true]);
  assert.deepEqual([800, 1000].map((ms) => giveUp(d(), t(60_000 + ms, { since: 60_000, last: 59_000 }))), [false, true]);
  assert.equal(giveUp(d(), t(201_000, { since: 200_000, last: 59_000 })), false, "很久以前壞的不算");
  assert.deepEqual([5000, 9100].map((ms) => giveUp(d(), t(ms, { pin: true }))), [false, true]);
  assert.deepEqual([5900, 6100].map((ms) => giveUp(d(), t(ms, { wait: 6000 }))), [false, true], "等幾秒聽後台的");
});
test("正在播的、資料來了的、手機不准自己播的都不換；播到一半停住八秒才換", () => {
  assert.equal(giveUp(d({ moved: true }), t(99_000)), false);
  assert.equal(giveUp(d({ heard: true }), t(99_000)), false);
  assert.equal(giveUp(d({ denied: true }), t(99_000)), false);
  assert.deepEqual([7000, 8100].map((ms) => giveUp(d({ moved: true, waiting: 1000 }), t(1000 + ms))), [false, true]);
});
