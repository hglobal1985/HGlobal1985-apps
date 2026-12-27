/** 靜音鈕和工具列標題的規則。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { flipMute, isMuted, PREFS_DEFAULT, type Prefs, quietStart, readPrefs, withPatch } from "../src/store/prefs-core.ts";
import { barFit } from "../src/theme/bar-fit.ts";

const from = (p: Partial<Prefs>): Prefs => ({ ...PREFS_DEFAULT, ...p });
/** 按一下靜音鈕。 */
const press = (p: Prefs, hasMusic = true): Prefs => withPatch(p, flipMute(p, hasMusic));
const now = (p: Prefs) => [p.music, p.sound];

test("按一下兩項都安靜，再按一下都回來", () => {
  const off = press(from({}));
  assert.deepEqual([now(off), isMuted(off, true)], [[false, false], true]);
  assert.deepEqual(now(press(off)), [true, true]);
});
test("恢復時，他自己在設定裡關掉的那一項不會被打開", () => {
  for (const own of [{ music: false }, { sound: false }]) {
    const p = from(own);
    assert.equal(isMuted(p, true), false, "只關一項還不算靜音");
    assert.deepEqual(now(press(press(p))), now(p));
    assert.deepEqual(now(press(press(press(press(p))))), now(p), "多按幾次也一樣");
  }
});
test("和設定頁的兩個開關是同一份：在設定裡一個一個關掉也算靜音，靜音時在設定裡打開一項就不是靜音", () => {
  const one = withPatch(from({}), { music: false });
  const both = withPatch(one, { sound: false });
  assert.equal(isMuted(both, true), true);
  assert.deepEqual(now(press(both)), [false, true], "恢復的是最後還開著的那一項，更早關掉的音樂不打開");
  const back = withPatch(press(from({})), { music: true });
  assert.deepEqual([isMuted(back, true), now(press(press(back)))], [false, [true, false]]);
});
test("關掉網站再打開還記得；以前存的偏好沒有這一項，也恢復得了", () => {
  const off = press(from({ music: false }));
  const again = readPrefs(JSON.stringify(off), null);
  assert.deepEqual(now(press(again)), [false, true]);
  assert.deepEqual(now(press(readPrefs('{"music":false,"sound":false}', null))), [true, true]);
  assert.deepEqual(readPrefs('{"back":["sound","別的",3]}', null).back, ["sound"]);
});
test("後台沒開背景音樂、或這台不能播：這一顆照樣按得動，只看按鈕的聲音", () => {
  assert.equal(isMuted(from({ sound: false }), false), true);
  const off = press(from({}), false);
  assert.equal(isMuted(off, false), true);
  assert.deepEqual(now(press(off, false)), [true, true], "音樂的設定原封不動地回來，之後後台打開就有");
  // 音樂開著、按鈕的聲音自己關的：這台又沒有音樂可以放，按下去一定要有反應。
  assert.equal(press(from({ sound: false }), false).sound, true);
  assert.equal(press(press(press(from({ sound: false }), false), false), false).sound, true);
});
test("改別的偏好不會動到要恢復什麼", () => {
  const off = press(from({ music: false }));
  assert.deepEqual(withPatch(off, { size: 1.3 }).back, off.back);
});

test("工具列的標題：平常不動；被擠到一個字一行就自己排一行；兩三個字的縮小一點", () => {
  assert.deepEqual(barFit("夜深了，林示範", 210, 1, false), { below: false, size: 19, line: 25, fixed: false });
  assert.equal(barFit("夜深了，林示範", 84, 2.2, true).below, true);
  assert.equal(barFit("報名紀錄", 200, 2.2, true).below, false);
  assert.deepEqual(barFit("我的", 60, 2.2, true), { below: false, size: 22, line: 25, fixed: true });
  assert.equal(barFit("我的", 124, 2.2, true).fixed, false, "放得下就用原本的大小，不可以比副標還小");
  assert.equal(barFit("聊天", 20, 2.2, true).below, true, "連縮小都放不下才排到下面");
  assert.equal(barFit("寰宇總部廣播系統", 170, 1, false).below, false);
  assert.equal(barFit("Line雲端頻道", 150, 1, false).below, false);
  assert.equal(barFit("這是一個長到要排成好幾行才放得下的課程名稱示範", 170, 1, false).below, false, "16 級字一行十個字、三行放得下");
  assert.equal(barFit("這是一個長到要排成好幾行才放得下的課程名稱示範", 100, 1, false).below, true);
});

test("每次進來先靜音；按一下回到他原本的樣子，在設定裡關掉的那一項不會被打開；字的大小這些不動", () => {
  for (const own of [{}, { music: false }, { sound: false }]) {
    const p = from({ ...own, size: 1.4, simple: true });
    const once = quietStart(p);
    assert.deepEqual([now(once), once.size, once.simple], [[false, false], 1.4, true]);
    // 一直沒按、隔天又進來一次也一樣。
    assert.deepEqual(now(press(quietStart(once))), now(p));
  }
});
