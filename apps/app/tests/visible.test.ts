/** 手機鍵盤打開時看得到的範圍（visible.web.ts）：用假的 iPhone，會把整個畫面往上推、好讓最下面的輸入框露出來。 */
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { createElement } from "react";
// @ts-expect-error 只有測試用到，沒有另外裝型別
import { renderToString } from "react-dom/server";

const FULL = 800;
const KEYBOARD = 336;
class Eyes extends EventTarget {
  height = FULL;
  offsetTop = 0;
  scale = 1;
}
const vv = new Eyes();
/** 正在打字的那一格下緣離整頁底部多遠；follow＝它會跟著鍵盤往上讓。 */
let field: { up: number; follow: boolean } | null = null;
let pulled = 0;
/** iPhone 收到「捲回最上面」以後，過一下才真的回到原位、再通知一次。 */
let obeys = true;
let apple = true;
const input = {
  tagName: "TEXTAREA",
  parentElement: null,
  getBoundingClientRect: () => {
    const bottom = FULL - field!.up - (field!.follow ? seen().bottom : 0);
    return { top: bottom - 44, bottom };
  },
};
const win = Object.assign(new EventTarget(), {
  visualViewport: vv,
  innerHeight: FULL,
  innerWidth: 390,
  scrollTo: () => {
    pulled++;
    if (obeys) setTimeout(() => push(0), 5);
  },
  setTimeout,
});
Object.assign(globalThis, {
  window: win,
  CSS: { supports: () => apple },
  requestAnimationFrame: (fn: () => void) => setTimeout(fn, 1),
  document: Object.defineProperty(new EventTarget(), "activeElement", { get: () => (field ? input : null) }),
});
const { useVisible } = await import("@kit/theme/visible.web.ts");
const seen = (): ReturnType<typeof useVisible> => {
  let v: ReturnType<typeof useVisible>;
  renderToString(createElement(() => ((v = useVisible()), null)));
  return v!;
};
const push = (top: number) => ((vv.offsetTop = top), vv.dispatchEvent(new Event("scroll")));
const keyboard = (on: boolean, high = KEYBOARD) => ((vv.height = FULL - (on ? high : 0)), vv.dispatchEvent(new Event("resize")));
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

beforeEach(async () => {
  field = null;
  obeys = apple = true;
  win.innerHeight = FULL;
  vv.scale = 1;
  vv.offsetTop = 0;
  seen();
  keyboard(false);
  await wait(120);
  pulled = 0;
});
test("鍵盤打開、畫面被推上去：分頁列照樣知道鍵盤開著，排好以後把畫面拉回來", async () => {
  field = { up: 8, follow: true };
  keyboard(true);
  push(KEYBOARD);
  assert.deepEqual(seen(), { height: FULL - KEYBOARD, bottom: 0, typing: true });
  await wait(140);
  assert.equal(pulled, 1);
  assert.deepEqual(seen(), { height: FULL - KEYBOARD, bottom: KEYBOARD, typing: true });
  field = null;
  keyboard(false);
  assert.deepEqual(seen(), { height: FULL, bottom: 0, typing: false });
});
test("拉回來會蓋住正在打字的那一格：照手機推的，不拉", async () => {
  field = { up: 100, follow: false };
  keyboard(true);
  push(KEYBOARD);
  await wait(140);
  push(KEYBOARD - 1);
  await wait(140);
  assert.equal(pulled, 0);
  assert.equal(seen().bottom, 1);
});
test("拉了手機不理：照它的位置排，也不再一直試", async () => {
  field = { up: 8, follow: true };
  obeys = false;
  keyboard(true);
  push(KEYBOARD);
  await wait(450);
  push(KEYBOARD - 1);
  await wait(140);
  assert.equal(pulled, 1);
  assert.equal(seen().bottom, 1);
});
test("收起鍵盤以後畫面沒有完全回來：不留空白，也把位置拉正", async () => {
  vv.height = FULL - 60;
  push(24);
  assert.deepEqual(seen(), { height: FULL - 60, bottom: 0, typing: false });
  await wait(140);
  assert.equal(pulled, 1);
});
test("用兩指放大不是打開鍵盤；整頁一起縮小（App 裡的瀏覽器）是", () => {
  vv.scale = 2;
  vv.height = FULL / 2;
  push(100);
  assert.deepEqual(seen(), { height: FULL, bottom: 0, typing: false });
  vv.scale = 1;
  vv.offsetTop = 0;
  field = { up: 8, follow: true };
  win.innerHeight = FULL - KEYBOARD;
  keyboard(true);
  assert.deepEqual(seen(), { height: FULL - KEYBOARD, bottom: 0, typing: true });
});
test("安卓不會照著捲回去：不拉，照它的位置排", async () => {
  apple = false;
  field = { up: 8, follow: true };
  keyboard(true);
  push(100);
  await wait(140);
  assert.equal(pulled, 0);
  assert.deepEqual(seen(), { height: FULL - KEYBOARD, bottom: KEYBOARD - 100, typing: true });
});
