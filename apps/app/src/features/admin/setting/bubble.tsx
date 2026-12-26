/** 預覽：朋友在 LINE 收到的樣子（訊息泡泡、下面的預覽卡）。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Icon, Text } from "@kit/ui";

export function Bubble({ text, label }: { text: string; label?: string }) {
  const { c, sp } = useTheme();
  return (
    <View style={{ gap: 4 }}>
      {label ? (
        <Text variant="caption" tone="muted">
          {label}
        </Text>
      ) : null}
      <View style={{ alignSelf: "flex-start", maxWidth: "100%", backgroundColor: c.accentSoft, borderRadius: 18, borderTopLeftRadius: 4, paddingHorizontal: sp(14), paddingVertical: sp(10) }}>
        <Text variant="callout">
          {text.split(/(https?:\/\/\S+)/).map((part, i) => (
            <Text key={i} variant="callout" tone={i % 2 ? "accent" : undefined} style={i % 2 ? { textDecorationLine: "underline" } : undefined}>
              {part}
            </Text>
          ))}
        </Text>
      </View>
    </View>
  );
}
export function LinkCard({ title, body }: { title: string; body: string }) {
  const { c, sp, sz } = useTheme();
  return (
    <View style={{ borderRadius: 18, overflow: "hidden", borderWidth: 1, borderColor: c.border, maxWidth: sz(340) }}>
      <View style={{ height: sz(120), backgroundColor: c.surfaceMuted, alignItems: "center", justifyContent: "center" }}>
        <Icon name="image-outline" size={34} color={c.textMuted} />
      </View>
      <View style={{ padding: sp(12), gap: 4 }}>
        <Text variant="callout" bold lines={2}>
          {title}
        </Text>
        {body ? (
          <Text variant="caption" tone="muted" lines={2}>
            {body}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
