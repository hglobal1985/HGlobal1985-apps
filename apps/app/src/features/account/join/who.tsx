/** 三種身分的大卡片：一眼看懂自己是哪一種。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Icon, type IconName, Press, Text } from "@kit/ui";
import type { Identity } from "@shared/id-api.ts";

const SAY: Record<Identity, { icon: IconName; sub: string }> = {
  business: { icon: "briefcase-outline", sub: "有在經營安麗事業，有自己的上手" },
  consumer: { icon: "bag-handle-outline", sub: "有安麗會員編號，自己買來用" },
  non_amway: { icon: "person-outline", sub: "沒有加入安麗，想來看看、聽課" },
};
export function WhoCards({ options, value, onChange, error, title = "你是哪一種" }: { options: { value: Identity; label: string }[]; value: Identity | null; onChange: (v: Identity) => void; error?: string | null; title?: string }) {
  const { c, sz, sp } = useTheme();
  return (
    <View role="radiogroup" style={{ gap: sp(8) }}>
      <Text variant="callout" bold>
        {title}
      </Text>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Press
            key={o.value}
            role="radio"
            aria-checked={on}
            squeeze="row"
            onPress={() => onChange(o.value)}
            style={{ flexDirection: "row", alignItems: "center", gap: sp(12), minHeight: sz(70), padding: sp(14), borderRadius: 18, borderWidth: 2, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accentSoft : c.surface }}
          >
            <Icon name={SAY[o.value].icon} size={26} color={on ? c.accentText : c.textMuted} />
            <View style={{ flex: 1 }}>
              <Text bold>{o.label}</Text>
              <Text variant="callout" tone="muted">
                {SAY[o.value].sub}
              </Text>
            </View>
            <Icon name={on ? "checkmark-circle" : "ellipse-outline"} size={26} color={on ? c.accentText : c.border} />
          </Press>
        );
      })}
      {error ? (
        <Text variant="caption" tone="danger" role="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
