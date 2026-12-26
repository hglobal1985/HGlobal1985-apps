/**
 * 現在真的看得到的範圍（手機鍵盤打開時會變矮）。面板、固定在底部的按鈕靠它貼著鍵盤。
 * 只在大小真的變了才量、量一次大家共用：讀視窗高度會逼瀏覽器馬上重排，每個元件每次畫都量的話，換一頁要多等三成的時間。
 */
import { useSyncExternalStore } from "react";

export type Visible = {
  height: number;
  /** 被鍵盤蓋住多高。 */
  bottom: number;
};
let now: Visible | null = null;
const measure = (): Visible => {
  const vv = window.visualViewport;
  const height = Math.round(vv ? vv.height : window.innerHeight);
  const bottom = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
  return !now || height !== now.height || bottom !== now.bottom ? { height, bottom } : now;
};
/** 鍵盤打開了：正在打字的那一格被蓋住的話，捲到鍵盤上面。整頁是在一個框裡面捲的，手機自己不一定會捲。 */
const showTyping = () => {
  const el = document.activeElement;
  if (!now || !el || !/^(TEXTAREA|INPUT)$/.test(el.tagName)) return;
  const under = el.getBoundingClientRect().bottom + 16 - (window.visualViewport?.offsetTop ?? 0) - now.height;
  if (under <= 0) return;
  let box = el.parentElement;
  while (box && !(box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
  if (box) box.scrollTop += under;
};
/** 等頁面照新的高度排好再看。 */
const soon = () => requestAnimationFrame(() => requestAnimationFrame(showTyping));
const waiting = new Set<() => void>();
const changed = () => {
  const was = now?.bottom ?? 0;
  now = measure();
  waiting.forEach((fn) => fn());
  // 只在打開的那一刻、和真的打字的時候捲：打到一半自己往上捲去看別的，不可以被拉回來。
  if (!was && now.bottom) soon();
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
