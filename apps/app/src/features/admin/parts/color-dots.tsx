/** 選一個顏色：一排色塊，選中的有勾。現在的顏色不在清單裡時排在最前面，不會被換掉。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Icon, Press, Text } from "@kit/ui";

export function ColorDots({ label = "顏色", list, value, onChange, none }: { label?: string; list: readonly string[]; value: string; onChange: (c: string) => void; /** 可以不選：第一格寫這幾個字，選了回空白。 */ none?: string }) {
  const { c, sp, sz } = useTheme();
  const has = !value || list.some((x) => x.toUpperCase() === value.toUpperCase());
  const all = [...(none ? [""] : []), ...(has ? [] : [value]), ...list];
  return (
    <View style={{ gap: sp(6) }}>
      <Text bold>{label}</Text>
      <View role="radiogroup" aria-label={label} style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
        {all.map((x, i) => {
          const on = x.toUpperCase() === value.toUpperCase();
          return (
            <Press
              key={x || "none"} role="radio" aria-checked={on} label={x ? `第 ${i + (none ? 0 : 1)} 種顏色` : none!} onPress={() => onChange(x)}
              style={{ minWidth: sz(44), height: sz(44), paddingHorizontal: x ? 0 : sp(12), borderRadius: 14, borderWidth: on ? 3 : 1, borderColor: on ? c.accent : c.border, backgroundColor: x || c.surface, alignItems: "center", justifyContent: "center" }}
            >
              {x ? null : <Text variant="callout">{none}</Text>}
              {x && on ? (
                <View style={{ width: sz(24), height: sz(24), borderRadius: 999, backgroundColor: c.accent, alignItems: "center", justifyContent: "center" }}>
                  <Icon name="checkmark" size={16} color={c.textOnAccent} />
                </View>
              ) : null}
            </Press>
          );
        })}
      </View>
    </View>
  );
}
