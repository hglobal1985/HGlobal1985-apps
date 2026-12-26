/** 左右換月份、換一年的那一列。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { IconButton, Text } from "@kit/ui";

export function Turn({ title, sub, back, next }: { title: string; sub?: string; back: { say: string; go: () => void }; next: { say: string; go: () => void; off?: boolean } }) {
  const { sp } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
      <IconButton icon="chevron-back" look="soft" label={back.say} onPress={back.go} />
      <View style={{ flex: 1 }}>
        <Text variant={title.length > 12 ? "headline" : "title"} center>
          {title}
        </Text>
        {sub ? (
          <Text variant="callout" tone="muted" center style={{ textWrap: "balance" } as object}>
            {sub}
          </Text>
        ) : null}
      </View>
      <IconButton icon="chevron-forward" look="soft" label={next.say} disabled={next.off} onPress={next.go} />
    </View>
  );
}
