/** 最上面：這段時間一句話的結論、每天的長條、十種數字；點一種數字，上面就換成它的圖。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Card, CardGrid, Press, Text } from "@kit/ui";
import { barsOf, beforeText, changeOf, headline, METRICS, type MetricKey, numText, periodText, type StatsPage } from "@shared/stats.ts";
import { DayBars } from "../parts/day-bars.tsx";
import { spanText } from "./part.ts";

type Metric = (typeof METRICS)[number];
/** cols＝數字格一排幾個（十格，2 或 5 才不會剩一格）。 */
export function Now({ p, cols }: { p: StatsPage; cols: 2 | 5 }) {
  const [key, setKey] = useState<MetricKey>("people");
  const { sp, big } = useTheme();
  // 字放很大時一格寬一點，單位才放得下。
  const n = big ? (cols === 5 ? 2 : 1) : cols;
  const metric = METRICS.find((m) => m.key === key)!;
  return (
    <View style={{ gap: sp(10) }}>
      <Chart key={`${key}:${p.days}`} p={p} m={metric} />
      <CardGrid cols={n} gap={8}>
        {METRICS.map((m) => (
          <Tile key={m.key} p={p} m={m} on={m.key === key} onPress={() => setKey(m.key)} narrow={n === 5} />
        ))}
      </CardGrid>
    </View>
  );
}
/** 這個數字上面、下面要說的話。 */
function sayOf(p: StatsPage, m: Metric): { lead: string; n: number; tail: string; more: string } {
  const line = p.lines.find((l) => l.key === m.key);
  const all = line?.all ? `到現在一共 ${numText(line.all)} ${m.unit}` : "";
  if (m.key === "people") return { ...headline(p), more: `會員 ${numText(p.members)} 人、訪客 ${numText(p.guests)} 人` };
  const n = line?.n ?? 0;
  const lead = `${p.days === 1 ? "今天到現在" : periodText(p.days)}${m.label}`;
  const was = line?.was ?? null;
  if (was === null) return { lead, n, tail: "", more: all };
  if (p.days === 1) return { lead, n, tail: `昨天一整天 ${numText(was)} ${m.unit}`, more: all };
  const c = changeOf(n, was)!;
  return { lead, n, tail: c.up === null ? `和${beforeText(p.days)}一樣多` : `比${beforeText(p.days)}${c.text} ${m.unit}`, more: all };
}
function Chart({ p, m }: { p: StatsPage; m: Metric }) {
  const { sp } = useTheme();
  const say = sayOf(p, m);
  const people = m.key === "people";
  const days = p.lines.find((l) => l.key === m.key)?.days ?? [];
  const bars = barsOf(days, people);
  // 看今天、7 天時多畫幾天，看得出平常是多少；那幾根是灰的。
  const start = days.at(-p.days)?.day ?? "";
  const [pick, setPick] = useState(bars.at(-1)?.from ?? "");
  const words = (b: (typeof bars)[number]) => `${spanText(b.from, b.to, p.today)}：${people && b.from !== b.to ? "平均每天 " : ""}${numText(b.n)} ${m.unit}`;
  const now = bars.find((b) => b.from === pick) ?? bars.at(-1);
  return (
    <Card style={{ gap: sp(12) }}>
      <View style={{ gap: 2 }}>
        <Text variant="callout" tone="muted">
          {say.lead}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", columnGap: sp(6) }}>
          <Text variant="display">{numText(say.n)}</Text>
          <Text variant="headline">{m.unit}</Text>
          <Text variant="callout" tone="muted" style={{ marginLeft: sp(4) }}>
            {say.tail}
          </Text>
        </View>
        {say.more ? (
          <Text variant="caption" tone="muted">
            {say.more}
          </Text>
        ) : null}
      </View>
      {now ? (
        <View style={{ gap: sp(6) }}>
          <Text variant="caption" bold aria-live="polite">
            {words(now)}
          </Text>
          <DayBars days={bars.map((b) => ({ day: b.from, v: b.n, say: words(b), old: b.to < start }))} pick={now.from} onPick={setPick} label={`${m.label}，${p.days > 31 ? "每一根是一週" : "每一根是一天"}`} height={104} />
        </View>
      ) : null}
    </Card>
  );
}
function Tile({ p, m, on, onPress, narrow }: { p: StatsPage; m: Metric; on: boolean; onPress: () => void; narrow: boolean }) {
  const { c, sp } = useTheme();
  const line = p.lines.find((l) => l.key === m.key);
  const n = line?.n ?? 0;
  const was = line?.was ?? null;
  const change = p.days === 1 || (!n && !was) ? null : changeOf(n, was);
  const under = p.days === 1 ? (was ? `昨天 ${numText(was)}` : "") : (change?.text ?? "");
  return (
    <Press
      role="radio" aria-checked={on} label={`${m.label} ${numText(n)} ${m.unit}${under ? `，${under}` : ""}`} onPress={onPress}
      style={{ flexGrow: 1, padding: sp(10), gap: 1, borderRadius: 14, borderWidth: 2, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accentSoft : c.surface }}
    >
      <Text variant="caption" tone="muted" lines={1}>
        {m.label}
      </Text>
      <View style={narrow ? null : { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", columnGap: sp(6) }}>
        <Text variant="headline" lines={1}>
          {numText(n)}
          <Text variant="caption" tone="muted">
            {" "}
            {m.unit}
          </Text>
        </Text>
        <Text variant="tiny" bold={change?.up === true} tone={change?.up === true ? "accent" : "muted"} lines={1}>
          {under || " "}
        </Text>
      </View>
    </Press>
  );
}
