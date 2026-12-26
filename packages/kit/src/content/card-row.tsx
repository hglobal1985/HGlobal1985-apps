/** 一排左右滑的卡片（首頁「快要開始」「新上架」）。用滑鼠的電腦不好滑，改成排成格子。 */
import { Children, type ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { useLayout } from "../theme/layout.ts";
import { useTheme } from "../theme/theme.tsx";
import { CardGrid } from "../ui/card-grid";

export function CardRow({ children, width = 232, column }: { children: ReactNode; /** 一張多寬。 */ width?: number; /** 放在左右兩欄的左邊那一欄：滑到右邊不可以蓋到隔壁欄。 */ column?: boolean }) {
  const { sp, sz } = useTheme();
  const { desk, gutter } = useLayout();
  if (desk) return <CardGrid min={width}>{children}</CardGrid>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginLeft: -gutter, marginRight: column ? 0 : -gutter }} contentContainerStyle={{ gap: sp(12), paddingLeft: gutter, paddingRight: column ? 0 : gutter, paddingBottom: 6 }}>
      {Children.toArray(children).map((x, i) => (
        <View key={i} style={{ width: sz(width) }}>
          {x}
        </View>
      ))}
    </ScrollView>
  );
}
