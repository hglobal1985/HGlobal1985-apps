/** 一列最右邊的「⋮」或小按鈕：按鈕四周的空白往外推，字可以多寫幾個；手指按得到的大小不變（杜杜龍 2026-12-30：全站的列表都一樣）。 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { TAIL } from "./sizes.ts";

export function RowEnd({ children }: { children: ReactNode }) {
  const { sp } = useTheme();
  return children ? <View style={{ flexShrink: 0, marginLeft: -sp(TAIL.left), marginRight: -sp(TAIL.right) }}>{children}</View> : null;
}
