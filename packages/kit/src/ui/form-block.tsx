/** 設定頁、編輯頁的一塊：白卡片＋標題＋說明＋欄位。collapsible＝可以收合（預設收起來）。 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { Card } from "./card.tsx";
import { Fold } from "./fold.tsx";
import type { IconName } from "./icon";
import { Text } from "./text.tsx";

export function FormBlock({ title, hint, icon, children, collapsible, defaultOpen, right }: { title?: string; hint?: string; icon?: IconName; children: ReactNode; collapsible?: boolean; defaultOpen?: boolean; right?: ReactNode }) {
  const { sp } = useTheme();
  if (collapsible && title)
    return (
      <Card gap={0}>
        <Fold title={title} sub={hint} icon={icon} defaultOpen={defaultOpen} right={right}>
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
