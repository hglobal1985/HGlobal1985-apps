/** 會員真的感受到的速度：一種一列，和目標比、紅綠燈；按一列看最近 14 天，再按一根看那一天。最下面是斷線、卡住幾次。 */
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Card, Icon, Press, Section, Text } from "@kit/ui";
import { MISHAPS, SPEED_GOAL, SPEED_KINDS, type MishapLine, type SpeedDay, type SpeedLine } from "@shared/ops.ts";
import { DayBars } from "../parts/day-bars.tsx";
import { Lamp } from "../parts/lamp.tsx";

const sec = (n: number | null): string => (n === null ? "－" : `${n.toFixed(1)} 秒`);
const dayText = (day: string): string => `${Number(day.slice(5, 7))} 月 ${Number(day.slice(8))} 日`;
const sayDay = (d: SpeedDay): string => (d.n ? `${dayText(d.day)}：一半的人 ${sec(d.half)}，九成的人 ${sec(d.most)}以內（量到 ${d.n} 次）` : `${dayText(d.day)}：沒有人量到`);

export function Speeds({ list, mishaps }: { list: SpeedLine[]; mishaps: MishapLine[] }) {
  const [open, setOpen] = useState("");
  const { sp } = useTheme();
  const row = (kind: string) => ({ open: open === kind, onPress: () => setOpen(open === kind ? "" : kind) });
  return (
    <Section title="會員感受到的速度" look="plain">
      <Card gap={0}>
        <Text variant="caption" tone="muted" style={{ paddingBottom: sp(4) }}>
          右邊的數字：一半的人比這個快。按一列看每一天。
        </Text>
        {list.map((s) => (
          <Row key={s.kind} {...row(s.kind)} lamp={<Lamp state={s.state} />} title={SPEED_KINDS[s.kind]} sub={s.half === null ? `目標 ${SPEED_GOAL[s.kind][0]} 秒以內・還沒有人量到` : `目標 ${SPEED_GOAL[s.kind][0]} 秒以內`} big={sec(s.half)}>
            <Bars label={SPEED_KINDS[s.kind]} days={s.days.map((d) => ({ day: d.day, v: d.half, say: sayDay(d) }))} goal={{ v: SPEED_GOAL[s.kind][0], say: `目標 ${SPEED_GOAL[s.kind][0]} 秒` }} />
          </Row>
        ))}
      </Card>
      <Card gap={0}>
        {mishaps.map((m, i) => (
          <Row key={m.kind} {...row(m.kind)} top={!i} title={MISHAPS[m.kind]} sub={m.n ? `最近 14 天 ${m.n} 次` : "最近 14 天沒有發生"} big={`${m.days.at(-1)!.n} 次`}>
            <Bars label={MISHAPS[m.kind]} days={m.days.map((d) => ({ day: d.day, v: d.n, say: `${dayText(d.day)}：${d.n} 次` }))} />
          </Row>
        ))}
      </Card>
    </Section>
  );
}
function Row({ lamp, title, sub, big, open, onPress, top, children }: { lamp?: ReactNode; title: string; sub: string; big: string; open: boolean; onPress: () => void; /** 卡片的第一列：上面不畫線。 */ top?: boolean; children: ReactNode }) {
  const { c, sz, sp } = useTheme();
  return (
    <View style={{ borderTopWidth: top ? 0 : 1, borderColor: c.border }}>
      <Press label={`${title}：${big}，${sub}`} aria-expanded={open} onPress={onPress} style={{ flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: sz(56), paddingVertical: sp(8) }}>
        {lamp}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="callout" bold>
            {title}
          </Text>
          <Text variant="caption" tone="muted">
            {sub}
          </Text>
        </View>
        <Text variant="headline">{big}</Text>
        <Icon name={open ? "chevron-up" : "chevron-down"} size={18} color={c.textMuted} />
      </Press>
      {open ? <View style={{ gap: sp(8), paddingBottom: sp(14) }}>{children}</View> : null}
    </View>
  );
}
function Bars({ label, days, goal }: { label: string; days: { day: string; v: number | null; say: string }[]; goal?: { v: number; say: string } }) {
  const [pick, setPick] = useState(days.at(-1)!.day);
  return (
    <>
      <DayBars label={`${label}，最近 14 天`} days={days} pick={pick} onPick={setPick} goal={goal} />
      <Text variant="caption" tone="muted">
        {(days.find((d) => d.day === pick) ?? days.at(-1)!).say}
      </Text>
    </>
  );
}
