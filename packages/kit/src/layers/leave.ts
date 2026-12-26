/** 離開目前這一頁。上方工具列的返回鈕、儲存後自動離開，都用這裡，不要自己寫 router.back()。 */
import { router } from "expo-router";
import { onSite } from "../data/path.ts";
import { canStepBack, layers, stepBack } from "./platform";

/** 有填到一半的東西就先問，問完（存了或放棄）才做；沒有就直接做。分頁列、側欄、任何會離開這一頁的按鈕都用它。 */
export function attempt(action: () => void): void {
  const asking = layers.asking();
  if (asking) asking.close(action);
  else action();
}

/**
 * 回上一頁。從 LINE、通知直接打開這一頁時，前面沒有我們自己的頁面可以退，就去 up（上一層）。
 * 還有面板開著時不用先關，會自己處理。
 */
export function leavePage(up = "/home"): void {
  const can = canStepBack();
  if (can === true) stepBack();
  else if (can === null && router.canGoBack()) router.back();
  else router.replace(onSite(up) as never);
}
/** 按返回鈕：填到一半先問，沒有就回上一頁。 */
export const pressBack = (up?: string): void => attempt(() => leavePage(up));
