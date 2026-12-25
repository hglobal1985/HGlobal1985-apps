/** 一天 24 小時的長條（全站統計、短影音成效）：最多的那三個小時顏色深，按一根看那個小時。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Press, Text } from "@kit/ui";
import { busiest, hourText, numText } from "@shared/stats.ts";

/** say＝按了一根要說的：「打開 19 次」；empty＝還沒有資料時說的。 */
export function HourBars({ hours, say, empty, label }: { hours: readonly number[]; say: (n: string) => string; empty: string; label: string }) {
  const { c, sz } = useTheme();
  const [pick, setPick] = useState<number | null>(null);
  const hot = busiest(hours);
  const top = Math.max(...hours, 1);
  const deep = (h: number) => (pick === null ? !!hot && (h - hot.from + 24) % 24 < 3 : pick === h);
  return (
    <>
      <View style={{ gap: 2 }}>
        <Text variant="title">{hot ? hot.text : "還沒有紀錄"}</Text>
        <Text variant="caption" tone="muted" aria-live="polite">
          {!hot ? empty : pick === null ? "台灣時間；按一根長條看那個小時" : `${hourText(pick)}：${say(numText(hours[pick] ?? 0))}`}
        </Text>
      </View>
      <View role="group" aria-label={label} style={{ gap: 4 }}>
        <View style={{ height: sz(84), flexDirection: "row", gap: 2 }}>
          {Array.from({ length: 24 }, (_, h) => hours[h] ?? 0).map((n, h) => (
            <Press key={h} label={`${hourText(h)}，${say(numText(n))}`} aria-pressed={pick === h} onPress={() => setPick(pick === h ? null : h)} style={{ flex: 1, justifyContent: "flex-end" }}>
              <View style={{ height: Math.max(3, (n / top) * sz(84)), backgroundColor: n ? c.accent : c.border, opacity: deep(h) || !n ? 1 : 0.42, borderTopLeftRadius: 4, borderTopRightRadius: 4 }} />
            </Press>
          ))}
        </View>
        <View style={{ flexDirection: "row" }}>
          {["凌晨 12 點", "早上 6 點", "中午 12 點", "晚上 6 點"].map((t) => (
            <Text key={t} variant="tiny" tone="muted" style={{ flex: 1 }}>
              {t}
            </Text>
          ))}
        </View>
      </View>
    </>
  );
}
