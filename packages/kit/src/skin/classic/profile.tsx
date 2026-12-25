/** 個人頁上面那一塊：頭像、名字、獎銜・中心、獎章、學習數字。 */
import { View } from "react-native";
import { useTheme } from "../../theme/theme.tsx";
import { Avatar } from "../../ui/avatar.tsx";
import { Card } from "../../ui/card.tsx";
import { RankBadge } from "../../ui/rank-badge.tsx";
import { Text } from "../../ui/text.tsx";
import type { ProfileProps } from "../types.ts";

export default function Profile({ name, avatar, rankName, badge, center, system, titles, stats, onAvatar, actions }: ProfileProps) {
  const { c, sp, sz } = useTheme();
  return (
    <Card gap={12}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(14) }}>
        <Avatar name={name} src={avatar} size={72} onPress={onAvatar} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="title" lines={2}>
            {name}
          </Text>
          {rankName ? (
            <Text bold tone="accent">
              {rankName}
            </Text>
          ) : null}
          <Text variant="callout" tone="muted">
            {[system, center, ...titles].filter(Boolean).join("・")}
          </Text>
        </View>
        <RankBadge badge={badge} width={sz(56)} label={rankName ?? undefined} />
      </View>
      {stats.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
          {stats.map((s) => (
            <View key={s.label} style={{ paddingHorizontal: sp(12), minHeight: sz(34), borderRadius: 999, justifyContent: "center", backgroundColor: s.strong ? c.gold : c.surfaceMuted }}>
              <Text variant="callout" bold style={{ color: s.strong ? c.goldText : c.text }}>
                {s.value} {s.label}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {actions}
    </Card>
  );
}
