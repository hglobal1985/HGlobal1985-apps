/** 橫條清單（排行、從哪裡來、各系列幾小時）：名字、數字，下面一條長短；最多的那條是滿的。 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Press, Text } from "@kit/ui";

/** say＝右邊的數字（含單位）；sub＝名字下面的小字；lead＝最左邊的圖或名次；path＝點了去哪裡、onPress＝點了做什麼；color＝這一條的顏色（預設深綠）。 */
export type Meter = { key: string; label: string; v: number; say: string; sub?: string; lead?: ReactNode; path?: string | null; onPress?: () => void; color?: string };
export function Meters({ list, max = Math.max(...list.map((x) => x.v)) }: { list: readonly Meter[]; max?: number }) {
  return (
    <View role="list">
      {list.map((x, i) => (
        <Row key={x.key} x={x} max={max} line={i < list.length - 1} />
      ))}
    </View>
  );
}
function Row({ x, max, line }: { x: Meter; max: number; line: boolean }) {
  const { c, sp } = useTheme();
  const body = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12), paddingVertical: sp(9), borderBottomWidth: line ? 1 : 0, borderColor: c.border }}>
      {x.lead}
      <View style={{ flex: 1, minWidth: 0, gap: sp(4) }}>
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: sp(10) }}>
          <Text variant="callout" bold lines={x.sub ? 1 : 2} style={{ flex: 1 }}>
            {x.label}
          </Text>
          <Text variant="callout" bold>
            {x.say}
          </Text>
        </View>
        {x.sub ? (
          <Text variant="caption" tone="muted" lines={1}>
            {x.sub}
          </Text>
        ) : null}
        <View style={{ height: 6, borderRadius: 3, backgroundColor: c.surfaceMuted }}>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: x.color ?? c.accent, width: `${max > 0 && x.v > 0 ? Math.max(1.5, (x.v / max) * 100) : 0}%` }} />
        </View>
      </View>
    </View>
  );
  const to = x.path;
  const press = x.onPress ?? (to ? () => go(to) : null);
  return press ? (
    <Press squeeze="row" role={to ? "link" : "button"} label={`${x.label}，${x.say}`} onPress={press}>
      {body}
    </Press>
  ) : (
    <View role="listitem">{body}</View>
  );
}
