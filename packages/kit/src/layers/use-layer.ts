/**
 * 打開了一層（面板、全螢幕視窗、選單、放大看圖）：按返回就關它。
 *   useLayer(open, close);
 * 換到別的頁面時會自動關掉，不會留在新的頁面上面。
 */
import { usePathname } from "expo-router";
import { useEffect, useRef } from "react";
import { layers } from "./platform";

export type LayerOptions = {
  /** 關閉前會問（填到一半）：返回時留在原地等他回答，也不會因為換頁自動關。 */
  asks?: boolean;
  /** 換頁時不要自動關（例如展開的播放器）。 */
  stay?: boolean;
};

export function useLayer(open: boolean, close: (then?: () => void) => void, { asks = false, stay = false }: LayerOptions = {}): void {
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  }, [close]);
  useEffect(() => {
    if (!open) return;
    const id = layers.open((then) => latest.current(then), asks);
    return () => layers.shut(id);
  }, [open, asks]);

  const path = usePathname();
  const was = useRef(path);
  useEffect(() => {
    const moved = was.current !== path;
    was.current = path;
    if (moved && open && !asks && !stay) latest.current();
  }, [path, open, asks, stay]);
}
