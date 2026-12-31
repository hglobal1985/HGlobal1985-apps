/**
 * 往下捲了一段：上方工具列的標題旁邊出現一個往上的箭頭，按標題就回到最上面。不放浮在內容上面的圓鈕，才不會擋到畫面（杜杜龍 2026-12-30）。
 * 一頁可能有好幾塊會捲（找課蓋上來的那一塊），只認最後捲的、還在畫面上的那一塊。
 */
import type { RefObject } from "react";
import type { ScrollViewInstance } from "react-native";
import { createStore } from "../store/store.ts";

type Box = RefObject<ScrollViewInstance | null>;
const far = createStore<Box | null>(null);
/** 捲過這麼多才需要回到最上面。 */
export const FAR = 320;
export const tellTop = (box: Box, y: number): void => far.set((now) => (y > FAR ? box : now === box ? null : now));
export const leaveTop = (box: Box): void => far.set((now) => (now === box ? null : now));
export const useToTop = (): (() => void) | null => {
  const box = far.use();
  return box ? () => box.current?.scrollTo({ y: 0, animated: true }) : null;
};
