/** 現在真的看得到的範圍（手機鍵盤打開時會變矮）。面板、固定在底部的按鈕靠它貼著鍵盤。 */
import { useSyncExternalStore } from "react";

export type Visible = {
  height: number;
  /** 被鍵盤蓋住多高。 */
  bottom: number;
};
let now: Visible = { height: 0, bottom: 0 };
const measure = () => {
  const vv = window.visualViewport;
  const height = Math.round(vv ? vv.height : window.innerHeight);
  const bottom = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
  if (height !== now.height || bottom !== now.bottom) now = { height, bottom };
  return now;
};
const subscribe = (fn: () => void) => {
  const vv = window.visualViewport;
  const on = () => fn();
  vv?.addEventListener("resize", on);
  vv?.addEventListener("scroll", on);
  window.addEventListener("resize", on);
  return () => {
    vv?.removeEventListener("resize", on);
    vv?.removeEventListener("scroll", on);
    window.removeEventListener("resize", on);
  };
};
export const useVisible = (): Visible => useSyncExternalStore(subscribe, measure, measure);
