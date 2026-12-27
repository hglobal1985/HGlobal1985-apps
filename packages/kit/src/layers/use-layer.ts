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
  /** 這一層是那一頁的一部分（在原地打開的一格）：換頁不關，退回來還開著。那一頁沒在看的時候 open 要給 false。 */
  inside?: boolean;
};

export function useLayer(open: boolean, close: (then?: () => void) => void, { asks = false, stay = false, inside = false }: LayerOptions = {}): void {
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  }, [close]);
  useEffect(() => {
    if (!open) return;
    let id = 0;
    const start = () => void (id = layers.open((then) => latest.current(then), asks, inside));
    // 在原地打開的：網址也跟著換，等換頁程式把網址寫好再登記。
    const wait = inside ? setTimeout(start, 20) : (start(), undefined);
    return () => {
      clearTimeout(wait);
      if (id) layers.shut(id);
    };
  }, [open, asks, inside]);

  const path = usePathname();
  const was = useRef(path);
  useEffect(() => {
    const moved = was.current !== path;
    was.current = path;
    if (moved && open && !asks && !stay && !inside) latest.current();
  }, [path, open, asks, stay, inside]);
}
