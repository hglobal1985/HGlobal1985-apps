/** 分頁鈕（同一頁裡切換兩、三塊內容）：淡底長條，選中的是深綠底白字。一列最多 3 個，多的自動排第二列。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { CountPill } from "./count-pill.tsx";
import { fitLine } from "./fit-line.ts";
import { flashText } from "./flash.ts";
import { Icon, type IconName } from "./icon";
import { Press } from "./press";
import { Text } from "./text.tsx";

export type SegmentOption<T extends string> = { key: T; label: string; icon?: IconName; count?: number; /** 暫時不能用的原因：灰色，按了會說明。 */ off?: string };
export function SegmentTabs<T extends string>({ options, value, onChange, perRow = 3 }: { options: readonly SegmentOption<T>[]; value: T; onChange: (key: T) => void; perRow?: number }) {
  const { c, sz, fs, big } = useTheme();
  const [width, setWidth] = useState<number | null>(null);
  const rows: SegmentOption<T>[][] = [];
  // 4 個排 2＋2，5 個排 3＋2：不會剩一個孤伶伶的。
  const each = options.length <= perRow ? options.length : Math.min(perRow, Math.ceil(options.length / Math.ceil(options.length / perRow)));
  for (let i = 0; i < options.length; i += each) rows.push(options.slice(i, i + each));
  // 字放得很大時：小圖示收起來，字再多縮一點，寧可小一點也不要一個字母掉到下一行。
  const pic = (o: SegmentOption<T>) => (big ? undefined : o.icon);
  // 只有一排、又擠到五個時：有數字的那一格寬一點，字才不會掉到下一行。
  const wide = (o: SegmentOption<T>) => (rows.length === 1 && each >= 4 && o.count ? 1.45 : 1);
  const all = rows.length === 1 ? options.reduce((n, o) => n + wide(o), 0) : each;
  const size = (o: SegmentOption<T>) => fitLine(o.label, width && ((width - 3 - 3 * each) / all) * wide(o) - 13 - (pic(o) ? sz(18) + 6 : 0) - (o.count ? sz(26) : 0), fs(16), fs(16) * (big ? 0.45 : 0.6));
  return (
    <View role="tablist" onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ padding: 3, gap: 3, borderRadius: 12, backgroundColor: c.surfaceMuted, alignSelf: "stretch" }}>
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
                style={{ flex: wide(o), minHeight: sz(44), borderRadius: 9, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", paddingHorizontal: 6, backgroundColor: on ? c.accent : undefined, opacity: o.off ? 0.45 : 1 }}
              >
                {pic(o) ? <Icon name={pic(o)!} size={18} color={ink} /> : null}
                <Text bold fixed lines={2} center style={{ color: ink, flexShrink: 1, fontSize: size(o) }}>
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
