/** 對方已經刪除帳號：輸入列的位置換成這一行說明，對話只能看。 */
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLayout, useTheme } from "@kit/theme";
import { Icon, Text } from "@kit/ui";

export function Sealed() {
  const { c, sp, sz } = useTheme();
  const { gutter } = useLayout();
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: sp(8), minHeight: sz(60), paddingHorizontal: gutter, paddingTop: sp(10), paddingBottom: Math.max(sp(10), bottom), borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface }}>
      <Icon name="lock-closed-outline" size={20} color={c.textMuted} />
      <Text variant="callout" tone="muted" style={{ flexShrink: 1 }}>
        他已經刪除帳號，這份對話封存起來了，只能看
      </Text>
    </View>
  );
}
