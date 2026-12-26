/** 兩顆（或三顆）按鈕並排，一樣寬。 */
import { Children, type ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";

export function Two({ children }: { children: ReactNode }) {
  const { sp } = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: sp(10) }}>
      {Children.toArray(children).map((x, i) => (
        <View key={i} style={{ flex: 1 }}>
          {x}
        </View>
      ))}
    </View>
  );
}
/** 一塊內容，和勾了好幾位以後貼在畫面最下面的那一排按鈕（交給 AdminScreen 的 footer）。 */
export type Piece = { body: ReactNode; footer?: ReactNode };
