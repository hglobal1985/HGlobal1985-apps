/** 一天裡幾點最多人：24 根長條，可以只看一種裝置；同時看得出大家用什麼打開。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Card, Chips, Press, Section, Text } from "@kit/ui";
import { busiest, type Device, DEVICE_LABEL, DEVICES, hourText, numText, partText, type StatsPage } from "@shared/stats.ts";

const sum = (list: readonly number[]): number => list.reduce((a, n) => a + n, 0);
export function Hours({ p }: { p: StatsPage }) {
  const { c, sz, sp } = useTheme();
  const [device, setDevice] = useState<Device | "all">("all");
  const [pick, setPick] = useState<number | null>(null);
  const every = Array.from({ length: 24 }, (_, h) => sum(Object.values(p.hours).map((row) => row[h] ?? 0)));
  const total = sum(every);
  const used = DEVICES.map((d) => ({ d, n: sum(p.hours[d] ?? []) })).filter((x) => x.n > 0);
  const now = device === "all" ? every : (p.hours[device] ?? []);
  const hot = busiest(now);
  const top = Math.max(...now, 1);
  const inHot = (h: number) => !!hot && (h - hot.from + 24) % 24 < 3;
  return (
    <Section title="幾點最多人" look="plain">
      <Card style={{ gap: sp(12) }}>
        <View style={{ gap: 2 }}>
          <Text variant="title">{hot ? `${hot.text}` : "還沒有紀錄"}</Text>
          <Text variant="caption" tone="muted" aria-live="polite">
            {pick !== null ? `${hourText(pick)}：打開 ${numText(now[pick] ?? 0)} 次` : hot ? "台灣時間；按一根長條看那個小時幾次" : "有人打開網站後，這裡會出現"}
          </Text>
        </View>
        <View role="group" aria-label="每個小時打開網站的次數" style={{ gap: 4 }}>
          <View style={{ height: sz(84), flexDirection: "row", gap: 2 }}>
            {now.map((n, h) => (
              <Press key={h} label={`${hourText(h)}，${numText(n)} 次`} aria-pressed={pick === h} onPress={() => setPick(pick === h ? null : h)} style={{ flex: 1, justifyContent: "flex-end" }}>
                <View style={{ height: Math.max(3, (n / top) * sz(84)), backgroundColor: n ? c.accent : c.border, opacity: pick === null ? (inHot(h) || !n ? 1 : 0.42) : pick === h ? 1 : 0.42, borderTopLeftRadius: 4, borderTopRightRadius: 4 }} />
              </Press>
            ))}
          </View>
          <View style={{ flexDirection: "row" }}>
            {["凌晨", "早上", "中午", "晚上"].map((t, i) => (
              <Text key={t} variant="tiny" tone="muted" style={{ flex: 1 }}>
                {t} {[12, 6, 12, 6][i]} 點
              </Text>
            ))}
          </View>
        </View>
        {used.length > 1 ? (
          <Chips
            label="只看一種裝置"
            options={[{ key: "all" as const, label: "全部" }, ...used.map(({ d, n }) => ({ key: d, label: `${DEVICE_LABEL[d]} ${partText(n, total)}` }))]}
            value={device}
            onChange={(d) => (setDevice(d), setPick(null))}
          />
        ) : null}
      </Card>
    </Section>
  );
}
