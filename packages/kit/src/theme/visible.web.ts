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
const waiting = new Set<() => void>();
const changed = () => {
  now = measure();
  waiting.forEach((fn) => fn());
};
/** 第一次用到才開始聽，之後一直聽著：沒有人在用的時候變了也要知道。 */
const read = (): Visible => {
  if (now) return now;
  window.visualViewport?.addEventListener("resize", changed);
  window.visualViewport?.addEventListener("scroll", changed);
  window.addEventListener("resize", changed);
  return (now = measure());
};
const subscribe = (fn: () => void) => {
  waiting.add(fn);
  return () => void waiting.delete(fn);
};
export const useVisible = (): Visible => useSyncExternalStore(subscribe, read, read);
