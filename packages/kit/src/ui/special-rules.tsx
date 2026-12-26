/** 編輯、設定畫面第一行的亮橘色橫幅「本卡特殊規則（3 條）」：按了展開，只能看。內容一律從 @shared/special.ts 來；沒有就不畫。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { Icon } from "./icon";
import { Press } from "./press";
import { Text } from "./text.tsx";

export function SpecialRules({ rules }: { rules: readonly string[] }) {
  const { c, sp, look } = useTheme();
  const [open, setOpen] = useState(false);
  if (!rules.length) return null;
  return (
    <View style={{ borderRadius: look.card.radius, borderWidth: 1.5, borderColor: c.warning, backgroundColor: c.warningSoft, overflow: "hidden" }}>
      <Press label={`本卡特殊規則，${rules.length} 條`} aria-expanded={open} squeeze="row" onPress={() => setOpen(!open)} style={{ flexDirection: "row", alignItems: "center", gap: sp(8), minHeight: 44, paddingHorizontal: sp(12), paddingVertical: sp(6) }}>
        <Icon name="star" size={18} color={c.warning} />
        <Text variant="callout" bold style={{ flex: 1, color: c.warning }}>
          本卡特殊規則（{rules.length} 條）
        </Text>
        <Icon name={open ? "chevron-up" : "chevron-down"} size={18} color={c.warning} />
      </Press>
      {open ? (
        <View style={{ gap: sp(6), paddingHorizontal: sp(12), paddingBottom: sp(12) }}>
          {rules.map((r) => (
            <Text key={r} variant="callout">
              ・{r}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}
