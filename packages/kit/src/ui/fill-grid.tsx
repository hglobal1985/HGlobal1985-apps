/**
 * 一定會把每一排填滿的卡片牆：張數不夠一排時卡片自己變大，不會右邊空一塊（杜杜龍 2026-12-27，手機、平板、電腦都要）。
 * 例如一排放得下 3 張：2 張＝各一半、4 張＝2＋2、5 張＝3＋2。render 的 w＝這一張在畫面上大約多寬（挑圖用）。
 * 張數固定、一排一排數字對齊的（統計格子）用 CardGrid。
 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { columnsFor, fillRows } from "../theme/layout-core.ts";
import { useRoom } from "../theme/layout.ts";
import { useTheme } from "../theme/theme.tsx";

export function FillGrid<T>({ items, keyOf, render, min = 150, gap = 12, max = 8 }: { items: T[]; keyOf: (x: T) => string; render: (x: T, w: number) => ReactNode; /** 一格最窄多少。 */ min?: number; gap?: number; max?: number }) {
  const { sp, sz } = useTheme();
  const room = useRoom();
  const g = sp(gap);
  return (
    <View style={{ gap: g }}>
      {fillRows(items, columnsFor(room, sz(min), g, max)).map((row) => (
        <View key={keyOf(row[0]!)} style={{ flexDirection: "row", gap: g }}>
          {row.map((x) => (
            <View key={keyOf(x)} style={{ flex: 1, minWidth: 0 }}>
              {render(x, Math.round((room - g * (row.length - 1)) / row.length))}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
