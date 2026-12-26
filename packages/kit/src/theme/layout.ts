/** 版面：手機／平板直式／平板橫式／電腦。畫面一律用 useLayout()，不寫死寬度和欄數。 */
import { createContext, useContext, useMemo } from "react";
import { useWindowDimensions } from "react-native";
import { isDesk, useLandscape } from "./device";
import { layoutOf, type Layout } from "./layout-core.ts";
import { useTheme } from "./theme.tsx";

/** 只有一部分寬度可用時（左右分欄、管理中心的中間那一欄），外框用它告訴裡面的畫面「你其實只有這麼寬」。 */
export const BoxWidth = createContext<number | null>(null);

export function useLayout(): Layout {
  const win = useWindowDimensions();
  const box = useContext(BoxWidth);
  const landscape = useLandscape();
  const { sp } = useTheme();
  const width = box ?? win.width;
  return useMemo(() => {
    const l = layoutOf(width, win.height, landscape, isDesk());
    // 分頁列放哪邊、右邊有沒有另一欄，是整個視窗的事，不看剩下的寬度。
    const whole = box === null ? l : layoutOf(win.width, win.height, landscape);
    return { ...l, side: whole.side, aside: whole.aside, gutter: sp(l.gutter) };
  }, [width, box, win.width, win.height, landscape, sp]);
}
/** 一頁裡內容真的有多寬（扣掉左右留白），算「一列放幾張」用：`tileColumns(useRoom())`。 */
export function useRoom(width: "read" | "wide" = "wide"): number {
  const l = useLayout();
  return Math.min(l.width - l.gutter * 2, width === "wide" ? l.wideMax : l.readMax);
}
