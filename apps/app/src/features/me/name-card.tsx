/** 小名片：頭像、名字、獎銜，下一行「寰宇新竹・全職安麗」。清單、食譜最上面用；按了到他的個人頁。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Avatar, Card, personHref, Pill, RankBadge, Text } from "@kit/ui";
import type { Card as Person } from "@shared/member.ts";
import { centerTitle } from "@shared/walk/center.ts";

export function NameCard({ who }: { who: Person }) {
  const { sp, sz } = useTheme();
  const where = [who.center ? centerTitle(who.center.name) : "", ...who.titles].filter(Boolean).join("・");
  return (
    <Card href={personHref(who)} label={`${who.name}的個人頁`}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(14) }}>
        <Avatar name={who.name} src={who.avatar} size={60} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: sp(8) }}>
            <Text variant="headline" lines={2} style={{ flexShrink: 1 }}>
              {who.name}
            </Text>
            {who.rankName ? <Pill label={who.rankName} tone="accent" /> : null}
          </View>
          {where ? (
            <Text variant="callout" tone="muted" lines={2}>
              {where}
            </Text>
          ) : null}
        </View>
        <RankBadge badge={who.badge} width={sz(44)} />
      </View>
    </Card>
  );
}
