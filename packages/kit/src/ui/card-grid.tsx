/** 卡片牆：`<CardGrid min={150}>…</CardGrid>` 一格最窄 150，放得下幾個就幾個；或直接給 cols。超過 30 張改用 List 的 columns。 */
import { Children, useState, type ReactNode } from "react";
import { View } from "react-native";
import { columnsFor } from "../theme/layout-core.ts";
import { useTheme } from "../theme/theme.tsx";

export function CardGrid({ children, cols, min = 150, gap = 12, max = 8 }: { children: ReactNode; cols?: number; min?: number; gap?: number; max?: number }) {
  const { sp, sz } = useTheme();
  const [w, setW] = useState(0);
  const g = sp(gap);
  const n = cols ?? columnsFor(w, sz(min), g, max);
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ flexDirection: "row", flexWrap: "wrap", margin: -g / 2 }}>
      {Children.toArray(children).map((x, i) => (
        <View key={i} style={{ width: `${100 / n}%`, padding: g / 2 }}>
          {x}
        </View>
      ))}
    </View>
  );
}
