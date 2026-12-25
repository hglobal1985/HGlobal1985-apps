/** 頁面裡的大標題（工具列以外，例如個人頁、中心頁的名字那一塊）。 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { Text } from "./text.tsx";

export function PageHeader({ title, subtitle, leading, right }: { title: string; subtitle?: string; leading?: ReactNode; right?: ReactNode }) {
  const { sp } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12) }}>
      {leading}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="display" role="heading">
          {title}
        </Text>
        {subtitle ? <Text tone="muted">{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}
