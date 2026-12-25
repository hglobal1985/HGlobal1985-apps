/** 會員真的感受到的速度：三條，每一條最近 14 天；按一根看那一天。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Card, Section, Text } from "@kit/ui";
import { SPEED_GOAL, SPEED_KINDS, type SpeedDay, type SpeedLine } from "@shared/ops.ts";
import { DayBars } from "../parts/day-bars.tsx";
import { Lamp } from "../parts/lamp.tsx";

const sec = (n: number | null): string => (n === null ? "－" : `${n.toFixed(1)} 秒`);
const sayDay = (d: SpeedDay): string => {
  const day = `${Number(d.day.slice(5, 7))} 月 ${Number(d.day.slice(8))} 日`;
  return d.n ? `${day}：一半的人 ${sec(d.half)}，九成的人 ${sec(d.most)}以內（量到 ${d.n} 次）` : `${day}：沒有人量到`;
};
export function Speeds({ list }: { list: SpeedLine[] }) {
  return (
    <Section title="會員感受到的速度" look="plain">
      {list.map((s) => (
        <Line key={s.kind} s={s} />
      ))}
    </Section>
  );
}
function Line({ s }: { s: SpeedLine }) {
  const { sp } = useTheme();
  const last = s.days[s.days.length - 1]!;
  const [pick, setPick] = useState(last.day);
  const day = s.days.find((d) => d.day === pick) ?? last;
  return (
    <Card gap={10}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
        <Lamp state={s.state} />
        <Text variant="callout" bold style={{ flex: 1 }}>
          {SPEED_KINDS[s.kind]}
        </Text>
        <Text variant="title">{sec(s.half)}</Text>
      </View>
      <DayBars label={`${SPEED_KINDS[s.kind]}，最近 14 天`} days={s.days.map((d) => ({ day: d.day, v: d.half, say: sayDay(d) }))} pick={day.day} onPick={setPick} goal={{ v: SPEED_GOAL[s.kind][1], say: `超過 ${SPEED_GOAL[s.kind][1]} 秒算慢` }} />
      <Text variant="caption" tone="muted">
        {sayDay(day)}
      </Text>
    </Card>
  );
}
