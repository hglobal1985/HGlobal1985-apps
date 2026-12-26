/**
 * 交棒（網頁版）：伺服器先畫好的那一層（#hg-frame），要等 App 的同一頁、連同裡面分開下載的每一塊都畫出來了才拿掉。
 * 早一點拿掉，慢的手機會看到整頁空白一下、或是內容不見又出現。
 */
import { loadingParts } from "@kit/ui/lazy.tsx";
import { loadingPages } from "./slots.ts";

/** 頁面出來了、只剩裡面某一塊特別慢：最多再等這麼久，不可以一直蓋著不能按。 */
const PATIENCE = 2500;

export function handOver(): (() => void) | undefined {
  const old = document.getElementById("hg-frame");
  if (!old) return;
  let late = 0;
  let asked = false;
  const look = () => {
    asked = false;
    if (loadingPages.get()) return;
    if (!loadingParts.get()) return done();
    late ||= window.setTimeout(done, PATIENCE);
  };
  // 等這一輪都登記完再看：外面那一塊好了、裡面又有一塊要下載時，數字會先變 0 再變 1。
  const ask = () => {
    if (!asked) queueMicrotask(look);
    asked = true;
  };
  const offs = [loadingPages.subscribe(ask), loadingParts.subscribe(ask)];
  const stop = () => {
    clearTimeout(late);
    offs.forEach((off) => off());
  };
  const done = () => {
    stop();
    old.remove();
  };
  ask();
  return stop;
}
/** 伺服器先畫的那一層還蓋著嗎。 */
export const covered = (): boolean => !!document.getElementById("hg-frame");
