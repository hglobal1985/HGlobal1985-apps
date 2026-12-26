/** 一格一格的大按鈕：八個房間、房間裡的頁。 */
import { View } from "react-native";
import { useTheme, type Tint } from "@kit/theme";
import { Card, CardGrid, CountPill, Icon, Text, type IconName } from "@kit/ui";

export type RoomCard = { key: string; title: string; hint?: string; icon: IconName; tint: Tint; href: string; count?: number };
export function RoomCards({ list }: { list: readonly RoomCard[] }) {
  const { sz, tint, sp } = useTheme();
  return (
    <CardGrid min={158} max={4}>
      {list.map((r) => (
        <Card key={r.key} href={r.href} label={r.title} gap={2} style={{ flexGrow: 1, minHeight: sz(r.hint ? 142 : 104) }}>
          <View style={{ width: sz(46), height: sz(46), borderRadius: 16, alignItems: "center", justifyContent: "center", marginBottom: sp(8) }}>
            <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, borderRadius: 16, backgroundColor: tint(r.tint), opacity: 0.14 }} />
            <Icon name={r.icon} size={26} color={tint(r.tint)} />
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text variant="headline" style={{ flexShrink: 1 }}>
              {r.title}
            </Text>
            {r.count ? <CountPill count={r.count} tone="danger" small /> : null}
          </View>
          {r.hint ? (
            <Text variant="caption" tone="muted">
              {r.hint}
            </Text>
          ) : null}
        </Card>
      ))}
    </CardGrid>
  );
}
