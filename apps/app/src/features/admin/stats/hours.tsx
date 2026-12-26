/** 一天裡幾點最多人，可以只看一種裝置；同時看得出大家用什麼打開。 */
import { useState } from "react";
import { useTheme } from "@kit/theme";
import { Card, Chips, Section } from "@kit/ui";
import { type Device, DEVICE_LABEL, DEVICES, partText, type StatsPage } from "@shared/stats.ts";
import { HourBars } from "../parts/hour-bars.tsx";

const sum = (list: readonly number[]): number => list.reduce((a, n) => a + n, 0);
export function Hours({ p }: { p: StatsPage }) {
  const { sp } = useTheme();
  const [device, setDevice] = useState<Device | "all">("all");
  const every = Array.from({ length: 24 }, (_, h) => sum(Object.values(p.hours).map((row) => row[h] ?? 0)));
  const total = sum(every);
  const used = DEVICES.map((d) => ({ d, n: sum(p.hours[d] ?? []) })).filter((x) => x.n > 0);
  return (
    <Section title="幾點最多人" look="plain">
      <Card style={{ gap: sp(12) }}>
        <HourBars key={device} hours={device === "all" ? every : (p.hours[device] ?? [])} say={(n) => `打開 ${n} 次`} empty="有人打開網站後，這裡會出現" label="每個小時打開網站的次數" />
        {used.length > 1 ? (
          <Chips
            label="只看一種裝置"
            options={[{ key: "all" as const, label: "全部" }, ...used.map(({ d, n }) => ({ key: d, label: `${DEVICE_LABEL[d]} ${partText(n, total)}` }))]}
            value={device}
            onChange={setDevice}
          />
        ) : null}
      </Card>
    </Section>
  );
}
