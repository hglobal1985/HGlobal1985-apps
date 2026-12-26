/**
 * 現在真的看得到的範圍（手機鍵盤打開時會變矮）。面板、固定在底部的按鈕靠它貼著鍵盤。
 * 只在大小真的變了才量、量一次大家共用：讀視窗高度會逼瀏覽器馬上重排，每個元件每次畫都量的話，換一頁要多等三成的時間。
 * iPhone 點最下面的輸入框時，會自己把整個畫面往上推好讓那一格露出來：標題和返回鈕被推出畫面，「被鍵盤蓋住多高」也變成 0。
 * 我們本來就會貼著鍵盤排，所以排好、確定那一格看得到，就把畫面拉回來（level）；看不到才照手機推的。
 */
import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

export type Visible = {
  height: number;
  /** 被鍵盤蓋住多高（要往上讓多少）。 */
  bottom: number;
  /** 鍵盤開著。整個畫面被手機推上去、或整頁一起縮小時，bottom 會是 0，所以要另外記。 */
  typing: boolean;
};
let now: Visible | null = null;
/** 正在照「沒有被推上去」排，等手機真的回到原位。 */
let flat = false;
/** 拉回來會蓋住的那一格：這次打字就照手機推的，不要一直試。 */
let leave: Element | null = null;
/** 同一個寬度時看過的最高高度：有些 App 裡的瀏覽器，打開鍵盤是整頁一起縮小。 */
let tall = { width: 0, height: 0 };

const typingIn = (): Element | null => {
  const el = document.activeElement;
  return el && /^(TEXTAREA|INPUT)$/.test(el.tagName) ? el : null;
};
/** 用兩指放大過：看得到的範圍變小不是因為鍵盤。 */
const scaleOf = () => window.visualViewport?.scale ?? 1;
const pushed = () => (flat || scaleOf() > 1.05 ? 0 : (window.visualViewport?.offsetTop ?? 0));
const measure = (): Visible => {
  const [vv, full, width] = [window.visualViewport, window.innerHeight, window.innerWidth];
  const height = Math.round(vv ? vv.height * scaleOf() : full);
  tall = { width, height: Math.max(full, tall.width === width ? tall.height : 0) };
  const typing = full - height >= 80 || (tall.height - height > 150 && !!typingIn());
  // 沒有在打字就一定是 0：iOS 26 收起鍵盤以後，看得到的高度有時候不會完全恢復，照著讓會在最下面留一條空白。
  const bottom = typing || typingIn() ? Math.max(0, Math.round(full - height - pushed())) : 0;
  return !now || height !== now.height || bottom !== now.bottom || typing !== now.typing ? { height, bottom, typing } : now;
};
/** 鍵盤打開了：正在打字的那一格被蓋住的話，捲到鍵盤上面。整頁是在一個框裡面捲的，手機自己不一定會捲。 */
const showTyping = () => {
  const el = typingIn();
  if (!now || !el) return;
  const under = el.getBoundingClientRect().bottom + 16 - pushed() - now.height;
  if (under <= 0) return;
  let box = el.parentElement;
  while (box && !(box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
  if (box) box.scrollTop += under;
};
/** 等頁面照新的高度排好再看。 */
const soon = () => requestAnimationFrame(() => requestAnimationFrame(showTyping));
const waiting = new Set<() => void>();
const tell = () => {
  now = measure();
  waiting.forEach((fn) => fn());
};
/** 裡面是蘋果的手機、平板（每一家瀏覽器都一樣）。安卓的 Chrome 不會照著捲回去，試了只會讓畫面跳一下。 */
const isApple = () => CSS.supports("-webkit-touch-callout", "none");
let timer = 0;
const level = () => {
  const vv = window.visualViewport;
  if (!vv || vv.offsetTop < 1 || scaleOf() > 1.05 || !isApple()) return;
  const el = now?.typing ? typingIn() : null;
  if (el && el === leave) return;
  flat = true;
  flushSync(tell);
  showTyping();
  const at = el?.getBoundingClientRect();
  if (at && (at.top < 0 || at.bottom > now!.height + 1)) {
    leave = el;
    flat = false;
    return tell();
  }
  window.scrollTo(0, 0);
  // 手機回到原位時會再通知一次；一直沒回去就照它的，不再試。
  timer = window.setTimeout(() => {
    if (vv.offsetTop >= 1) leave = el;
    flat = false;
    tell();
  }, 300);
};
const changed = () => {
  const was = now?.typing;
  if (flat && (window.visualViewport?.offsetTop ?? 0) < 1) flat = false;
  tell();
  // 只在打開的那一刻、和真的打字的時候捲：打到一半自己往上捲去看別的，不可以被拉回來。
  if (!was && now!.bottom) soon();
  if (was && !now!.typing) leave = null;
  // 鍵盤還在滑上來的時候會連續通知好幾次，停下來再拉。
  if (flat) return;
  clearTimeout(timer);
  timer = window.setTimeout(level, 80);
};
/** 第一次用到才開始聽，之後一直聽著：沒有人在用的時候變了也要知道。 */
const read = (): Visible => {
  if (now) return now;
  window.visualViewport?.addEventListener("resize", changed);
  window.visualViewport?.addEventListener("scroll", changed);
  window.addEventListener("resize", changed);
  // 打字換行時輸入框會長高，下面那一截又會被蓋住。
  document.addEventListener("input", () => void (now?.bottom && soon()));
  return (now = measure());
};
const subscribe = (fn: () => void) => {
  waiting.add(fn);
  return () => void waiting.delete(fn);
};
export const useVisible = (): Visible => useSyncExternalStore(subscribe, read, read);
