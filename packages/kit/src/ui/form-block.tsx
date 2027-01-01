/** 設定頁、編輯頁的一塊：白卡片＋標題＋說明＋欄位。collapsible＝可以收合（預設收起來）；在 AutoFold 裡面，整頁太長時自己會變成可以收合的。say＝收著時標題下面寫現在設成什麼（沒寫就寫說明）。 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { useAutoFold } from "./auto-fold.tsx";
import { Card } from "./card.tsx";
import { Fold } from "./fold.tsx";
import type { IconName } from "./icon";
import { Text } from "./text.tsx";

export function FormBlock({ title, hint, say, icon, children, collapsible, defaultOpen, right }: { title?: string; hint?: string; say?: string; icon?: IconName; children: ReactNode; collapsible?: boolean; defaultOpen?: boolean; right?: ReactNode }) {
  const { sp } = useTheme();
  const auto = useAutoFold(!!title && !collapsible);
  if ((collapsible || auto) && title)
    return (
      <Card gap={0}>
        <Fold title={title} sub={say || hint} icon={icon} defaultOpen={defaultOpen} right={right} keep={auto}>
          {say && hint ? (
            <Text variant="caption" tone="muted">
              {hint}
            </Text>
          ) : null}
          {children}
        </Fold>
      </Card>
    );
  return (
    <Card gap={14}>
      {title ? (
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: sp(8) }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="headline" role="heading">
              {title}
            </Text>
            {hint ? (
              <Text variant="caption" tone="muted">
                {hint}
              </Text>
            ) : null}
          </View>
          {right}
        </View>
      ) : null}
      {children}
    </Card>
  );
}
