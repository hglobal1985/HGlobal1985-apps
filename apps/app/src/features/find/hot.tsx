/** 不用打字就能找的：熱門字；最下面「還沒找到？」的那一塊。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Icon, type IconName, Press, Text } from "@kit/ui";

export function Tag({ label, onPress }: { label: string; onPress: () => void }) {
  const { c, sz, sp } = useTheme();
  return (
    <Press onPress={onPress} style={{ minHeight: sz(40), justifyContent: "center", paddingHorizontal: sp(13), borderRadius: 999, backgroundColor: c.accentSoft }}>
      <Text variant="callout" bold tone="accent">
        {label}
      </Text>
    </Press>
  );
}
export function HotWords({ tags, onWord }: { tags: readonly string[]; onWord: (q: string) => void }) {
  const { sp } = useTheme();
  if (!tags.length) return null;
  return (
    <View style={{ gap: sp(8) }}>
      <Text variant="callout" bold tone="muted">
        大家常找
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
        {tags.map((t) => (
          <Tag key={t} label={t} onPress={() => onWord(t)} />
        ))}
      </View>
    </View>
  );
}
export type Way = { icon: IconName; title: string; href?: string; onPress?: () => void };
export function EndCard({ ways, tags, onWord, columns }: { ways: readonly Way[]; tags: readonly string[]; onWord: (q: string) => void; columns: number }) {
  const { c, sz, sp } = useTheme();
  return (
    <View style={{ gap: sp(12), padding: sp(12), paddingBottom: sp(28) }}>
      <Text variant="headline" role="heading" aria-level={2}>
        還沒找到？
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
        {ways.map((x) => (
          <Press key={x.title} href={x.href} onPress={x.onPress} style={{ flexGrow: 1, flexBasis: `${Math.floor(100 / columns) - 5}%`, flexDirection: "row", alignItems: "center", gap: sp(6), minHeight: sz(50), paddingHorizontal: sp(8), borderRadius: 14, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border }}>
            <Icon name={x.icon} size={22} color={c.accentText} />
            <Text bold lines={2} style={{ flexShrink: 1, fontSize: 15 }}>
              {x.title}
            </Text>
          </Press>
        ))}
      </View>
      <HotWords tags={tags} onWord={onWord} />
    </View>
  );
}
