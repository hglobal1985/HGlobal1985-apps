/** 靜音鈕和工具列標題的規則。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { flipMute, isMuted, PREFS_DEFAULT, type Prefs, readPrefs, withPatch } from "../src/store/prefs-core.ts";
import { barFit, wideOf } from "../src/theme/bar-fit.ts";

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
  assert.deepEqual(now(readPrefs('{"music":false,"sound":false}', null)), [true, true]);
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

test("工具列的高度永遠不變：標題放不下就縮小，再放不下才排兩三行，怎麼排都不會超過", () => {
  assert.deepEqual(barFit("聊天", "寰宇行動大學 H-Global", 230, 56, 1), { size: 19, line: 23, sub: 13, subLine: 18, subRows: 1 });
  assert.ok(barFit("早安，示範會員", "寰宇行動大學 H-Global", 110, 56, 1).size < 19);
  const long = "這是一個長到要排成好幾行才放得下的課程名稱示範";
  for (const title of ["我的", "夜深了，林示範", long])
    for (const sub of ["", "高雄", "AI 模擬，不是本人・讀完 12 場分享"])
      for (const [room, high, text] of [[60, 56, 1], [100, 56, 1], [230, 56, 1], [84, 78, 2.2], [240, 78, 2.2], [600, 70, 1.2]] as const) {
        const x = barFit(title, sub, room, high, text);
        const rows = Math.ceil(wideOf(title) / Math.max(1, Math.floor(room / x.size)));
        assert.ok(x.size >= 4 && rows * x.line + x.subRows * x.subLine <= high, `${title}｜${sub}｜${room}：${rows} 行 ${JSON.stringify(x)}`);
      }
});

test("預設有聲音：那半天被「進來先靜音」存成關著的，打開一次；他自己關掉的一直記得", () => {
  const old = (back: string[]) => readPrefs(JSON.stringify({ music: false, sound: false, back, size: 1.4 }), null);
  assert.deepEqual([now(old(["music", "sound"])), old(["music", "sound"]).size], [[true, true], 1.4]);
  assert.deepEqual([now(old(["sound"])), now(old(["music"]))], [[false, true], [true, false]], "更早在設定關掉的那一項不打開");
  const again = (p: Prefs) => readPrefs(JSON.stringify(p), null);
  assert.deepEqual(now(again(again(press(old(["music", "sound"]))))), [false, false]);
  assert.deepEqual(now(readPrefs(null, null)), [true, true]);
});
