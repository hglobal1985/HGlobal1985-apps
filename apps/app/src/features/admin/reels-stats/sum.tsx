/** 最上面：一句話的結論、六個數字、一個可以直接照做的建議。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Card, CardGrid, flashText, Text, undoBar, type UndoInfo } from "@kit/ui";
import { KIND_LABEL } from "@shared/member.ts";
import { rateOf, type ReelStatsPage, type StatDays, type StatTip } from "@shared/reel-stats.ts";
import { numText } from "@shared/stats.ts";
import { ENOUGH, REELS_STATS, spanText, type Who, whoText } from "./part.ts";

export function Sum({ p, days, who }: { p: ReelStatsPage; days: StatDays; who: Who }) {
  const { sp } = useTheme();
  const n = p.total;
  const bars = p.bars.filter((b) => b.n.shows >= ENOUGH);
  const love = bars[0];
  const leave = [...bars].sort((a, b) => b.skip - a.skip)[0];
  const nums: [label: string, n: string][] = [
    ["滑過", `${numText(n.shows)} 支`], ["3 秒內滑走", `${rateOf(n, "skips")}%`], ["看完一整段", `${rateOf(n, "fulls")}%`],
    ["平均看", `${n.shows ? Math.round(n.secs / n.shows) : 0} 秒`], ["點看完整版", `${numText(n.opens)} 次`], ["按讚", `${numText(n.likes)} 個`],
  ];
  return (
    <Card style={{ gap: sp(14) }}>
      <Text variant="title">
        {love && leave && love.key !== leave.key ? `${whoText(who)}最愛看「${love.name}」，最常滑走「${leave.name}」。` : love ? `${whoText(who)}最愛看「${love.name}」。` : n.shows ? "滑的次數還不夠多，再過幾天就看得出大家愛看什麼。" : `${spanText(days)}還沒有人滑短影音。`}
      </Text>
      <CardGrid min={96} max={3} gap={12}>
        {nums.map(([label, v]) => (
          <View key={label}>
            <Text variant="caption" tone="muted" lines={1}>
              {label}
            </Text>
            <Text variant="headline" lines={1}>
              {v}
            </Text>
          </View>
        ))}
      </CardGrid>
    </Card>
  );
}
/** 一次只給最明顯的一個；「先不要」30 天內不再提。 */
export function Tip({ tip, days }: { tip: StatTip; days: StatDays }) {
  const { sp } = useTheme();
  const [busy, setBusy] = useState<"" | "yes" | "no">("");
  const answer = async (yes: boolean) => {
    setBusy(yes ? "yes" : "no");
    try {
      const { undo } = await api<{ undo: UndoInfo }>("POST", `${REELS_STATS}/tip`, { key: tip.key, yes, days });
      await refresh(REELS_STATS);
      undoBar(undo, () => void refresh(REELS_STATS));
    } catch (e) {
      flashText(errorText(e), "bad");
    } finally {
      setBusy("");
    }
  };
  return (
    <Card style={{ gap: sp(10) }}>
      <Text bold>
        建議：給{KIND_LABEL[tip.who]}的「{tip.name}」{tip.less ? "少" : "多"}一點
      </Text>
      <Text variant="callout" tone="muted">
        {tip.why}每滑 100 支，從 {tip.from} 支改成 {tip.to} 支。
      </Text>
      <View style={{ flexDirection: "row", gap: sp(10) }}>
        <View style={{ flex: 1 }}>
          <Button fullWidth variant="secondary" label="先不要" loading={busy === "no"} disabled={!!busy} onPress={() => void answer(false)} />
        </View>
        <View style={{ flex: 1 }}>
          <Button fullWidth label="好，就這樣改" loading={busy === "yes"} disabled={!!busy} onPress={() => void answer(true)} />
        </View>
      </View>
    </Card>
  );
}
