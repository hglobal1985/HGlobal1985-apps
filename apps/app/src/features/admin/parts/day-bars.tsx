/** 每天一根的長條圖（速度、花費、使用次數）：按一根就看那一天。只有一種顏色，要比的那條線用虛線標出來。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Press, Text } from "@kit/ui";

/** v＝高度，null＝那天沒有資料；say＝那一天的一句話（也念給看不到的人聽）；old＝拿來比的前一段時間，畫成灰的。 */
export type DayBar = { day: string; v: number | null; say: string; old?: boolean };
const short = (day: string): string => `${Number(day.slice(5, 7))}/${Number(day.slice(8))}`;
export function DayBars({ days, pick, onPick, height = 76, goal, foot, label }: { days: readonly DayBar[]; pick: string; onPick: (day: string) => void; height?: number; /** 一條虛線：超過這裡就是太多、太慢。 */ goal?: { v: number; say: string }; /** 下面三個字怎麼寫（一根是一個月的時候）；不給就是「12/3」和「今天」。 */ foot?: (day: string) => string; label: string }) {
  const { c, sz, sp } = useTheme();
  const tall = sz(height);
  const max = Math.max(...days.map((d) => d.v ?? 0), goal?.v ?? 0, 0.0001) * 1.06;
  const mid = Math.floor((days.length - 1) / 2);
  return (
    <View role="group" aria-label={label} style={{ gap: 4 }}>
      <View style={{ height: tall, flexDirection: "row", gap: 2 }}>
        {days.map((d) => {
          const on = d.day === pick;
          return (
            <Press key={d.day} label={d.say} aria-pressed={on} onPress={() => onPick(d.day)} style={{ flex: 1, height: tall, justifyContent: "flex-end", alignItems: "center" }}>
              <View
                style={{
                  width: "100%", maxWidth: sz(24), height: d.v === null ? 3 : Math.max(3, (d.v / max) * tall), backgroundColor: d.v === null ? c.border : d.old && !on ? c.textMuted : c.accent, opacity: on || d.v === null ? 1 : d.old ? 0.28 : 0.42,
                  borderTopLeftRadius: 4, borderTopRightRadius: 4,
                }}
              />
            </Press>
          );
        })}
        {goal ? (
          <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: (goal.v / max) * tall, borderTopWidth: 1, borderStyle: "dashed", borderColor: c.textMuted }}>
            <Text variant="tiny" tone="muted" style={{ position: "absolute", right: 0, bottom: 2, paddingHorizontal: 4, borderRadius: 4, backgroundColor: c.surface }}>
              {goal.say}
            </Text>
          </View>
        ) : null}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", paddingHorizontal: sp(2) }}>
        {[0, mid, days.length - 1].map((i) => (
          <Text key={i} variant="tiny" tone="muted">
            {foot ? foot(days[i]!.day) : i === days.length - 1 ? "今天" : short(days[i]!.day)}
          </Text>
        ))}
      </View>
    </View>
  );
}
