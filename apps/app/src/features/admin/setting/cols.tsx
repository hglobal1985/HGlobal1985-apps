/** 設定頁的排法：手機一欄，電腦和平板橫放分成兩欄。 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { useLayout, useTheme } from "@kit/theme";

export function Cols({ left, right, min = 900 }: { left: ReactNode; right: ReactNode; min?: number }) {
  const { sp } = useTheme();
  const { width } = useLayout();
  const two = width >= min;
  const col = { ...(two ? { flex: 1 } : null), minWidth: 0, gap: sp(14) };
  return (
    <View style={{ flexDirection: two ? "row" : "column", alignItems: two ? "flex-start" : "stretch", gap: sp(two ? 18 : 14) }}>
      <View style={col}>{left}</View>
      <View style={col}>{right}</View>
    </View>
  );
}
