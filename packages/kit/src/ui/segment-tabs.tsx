/** 分頁鈕（同一頁裡切換兩、三塊內容）：淡底長條，選中的是深綠底白字。一列最多 3 個，多的自動排第二列。 */
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { CountPill } from "./count-pill.tsx";
import { flashText } from "./flash.ts";
import { Icon, type IconName } from "./icon";
import { Press } from "./press";
import { Text } from "./text.tsx";

export type SegmentOption<T extends string> = { key: T; label: string; icon?: IconName; count?: number; /** 暫時不能用的原因：灰色，按了會說明。 */ off?: string };
export function SegmentTabs<T extends string>({ options, value, onChange, perRow = 3 }: { options: readonly SegmentOption<T>[]; value: T; onChange: (key: T) => void; perRow?: number }) {
  const { c, sz } = useTheme();
  const rows: SegmentOption<T>[][] = [];
  // 4 個排 2＋2，5 個排 3＋2：不會剩一個孤伶伶的。
  const each = options.length <= perRow ? options.length : Math.min(perRow, Math.ceil(options.length / Math.ceil(options.length / perRow)));
  for (let i = 0; i < options.length; i += each) rows.push(options.slice(i, i + each));
  return (
    <View role="tablist" style={{ padding: 3, gap: 3, borderRadius: 12, backgroundColor: c.surfaceMuted, alignSelf: "stretch" }}>
      {rows.map((row, i) => (
        <View key={i} style={{ flexDirection: "row", gap: 3 }}>
          {row.map((o) => {
            const on = o.key === value;
            const ink = on ? c.textOnAccent : c.text;
            return (
              <Press
                key={o.key}
                role="tab"
                aria-selected={on}
                aria-disabled={!!o.off}
                onPress={() => (o.off ? flashText(o.off, "plain") : onChange(o.key))}
                style={{ flex: 1, minHeight: sz(44), borderRadius: 9, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", paddingHorizontal: 6, backgroundColor: on ? c.accent : undefined, opacity: o.off ? 0.45 : 1 }}
              >
                {o.icon ? <Icon name={o.icon} size={18} color={ink} /> : null}
                <Text bold lines={1} style={{ color: ink, flexShrink: 1 }}>
                  {o.label}
                </Text>
                {o.count ? <CountPill count={o.count} small tone={on ? "accent" : "muted"} /> : null}
              </Press>
            );
          })}
        </View>
      ))}
    </View>
  );
}
