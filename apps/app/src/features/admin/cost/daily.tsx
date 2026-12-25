/** 這一期每天多花多少：按一根，或按左右箭頭，看那一天花在哪。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Card, IconButton, Section, Text } from "@kit/ui";
import { type CostDay, type CostPage, twdText } from "@shared/cost.ts";
import { DayBars } from "../parts/day-bars.tsx";
import { short } from "./part.ts";

const say = (d: CostDay): string => `${short(d.day)}：${d.usd === null ? "那天還沒有開始記" : `多花 ${twdText(d.usd)}`}`;
export function Daily({ p }: { p: CostPage }) {
  const { sp } = useTheme();
  const days = p.days;
  const [pick, setPick] = useState(days.at(-1)?.day ?? "");
  const at = Math.max(0, days.findIndex((d) => d.day === pick));
  const d = days[at];
  if (!d) return null;
  if (days.every((x) => !x.usd))
    return (
      <Section title="每天多花多少" look="plain">
        <Card>
          <Text variant="callout" tone="muted">
            {days.some((x) => x.usd !== null) ? "這一期每一天都在免費額度裡，沒有多花錢。" : "還沒有開始記，明天起就看得到每天花多少。"}
          </Text>
        </Card>
      </Section>
    );
  return (
    <Section title="每天多花多少" look="plain">
      <Card gap={10}>
        <DayBars label="這一期每天多花多少錢" days={days.map((x) => ({ day: x.day, v: x.usd, say: say(x) }))} pick={d.day} onPick={setPick} height={110} />
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <IconButton icon="chevron-back" label="前一天" disabled={at === 0} onPress={() => setPick(days[at - 1]!.day)} />
          <View aria-live="polite" style={{ flex: 1 }}>
            <Text center variant="callout" tone="muted">
              {short(d.day)}
              {at === days.length - 1 ? "（今天）" : ""}
            </Text>
            <Text center variant="title">
              {d.usd === null ? "還沒開始記" : twdText(d.usd)}
            </Text>
          </View>
          <IconButton icon="chevron-forward" label="後一天" disabled={at === days.length - 1} onPress={() => setPick(days[at + 1]!.day)} />
        </View>
        {d.top.map((x) => (
          <View key={x.name} style={{ flexDirection: "row", gap: sp(12) }}>
            <Text variant="callout" style={{ flex: 1 }}>
              {x.name}
            </Text>
            <Text variant="callout" bold>
              {twdText(x.usd)}
            </Text>
          </View>
        ))}
        <Text variant="caption" tone="muted">
          每天早上八點換日，和 Cloudflare 的帳單一樣。
        </Text>
      </Card>
    </Section>
  );
}
