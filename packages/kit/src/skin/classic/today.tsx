/** 今天三件事：一張白卡片，三列。 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "../../theme/theme.tsx";
import { Card } from "../../ui/card.tsx";
import { Icon } from "../../ui/icon";
import { ListRow } from "../../ui/list-row.tsx";
import { Pill } from "../../ui/pill.tsx";
import type { TodayProps } from "../types.ts";

export default function Today(p: TodayProps) {
  return <TodayView {...p} />;
}
/** top＝別款佈景放在卡片最上緣的裝飾。 */
export function TodayView({ items, top }: TodayProps & { top?: ReactNode }) {
  const { c, sp } = useTheme();
  if (!items.length) return null;
  return (
    <Card gap={0} style={{ paddingVertical: sp(4), overflow: top ? "hidden" : undefined }}>
      {top}
      {items.map((t, i) => (
        <ListRow
          key={t.key}
          icon={t.done ? "checkmark-circle" : t.icon}
          iconColor={t.done ? c.success : undefined}
          title={t.title}
          subtitle={t.sub}
          href={t.href}
          onPress={t.onPress}
          line={i < items.length - 1}
          right={
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              {t.tag ? <Pill label={t.tag.label} tone={t.tag.tone === "danger" ? "dangerSolid" : t.tag.tone} /> : null}
              <Icon name="chevron-forward" size={20} color={c.textMuted} />
            </View>
          }
        />
      ))}
    </Card>
  );
}
