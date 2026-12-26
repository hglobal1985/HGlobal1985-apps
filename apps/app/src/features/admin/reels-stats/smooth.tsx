/** 短影音順不順：每更新一次一行，比前一版明顯變慢的標出來，馬上知道是哪一次造成的（杜杜龍 2026-12-27）。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Card, Chips, ListRow, Section, Text } from "@kit/ui";
import { PLAT_LABEL, REEL_PLATS, type ReelPlat, type ReelStatsPage, smoothLines } from "@shared/reel-stats.ts";
import { numText } from "@shared/stats.ts";
import { dayText } from "@shared/time.ts";

export function Smooth({ p }: { p: ReelStatsPage }) {
  const { c, sp } = useTheme();
  const [plat, setPlat] = useState<ReelPlat | "all">("all");
  const { rows, notes } = p.smooth;
  if (!rows.length) return null;
  const plats = REEL_PLATS.filter((x) => rows.some((r) => r.plat === x));
  const list = smoothLines(rows, notes, plat).slice(0, 8);
  return (
    <Section title="每次更新以後順不順" look="plain">
      <Card style={{ gap: sp(8) }}>
        {plats.length > 1 ? <Chips options={[{ key: "all" as const, label: "全部" }, ...plats.map((x) => ({ key: x, label: PLAT_LABEL[x] }))]} value={plat} onChange={setPlat} /> : null}
        {list.map((x, i) => (
          <ListRow
            key={x.sha}
            dense
            line={i < list.length - 1}
            title={x.note.split("\n")[0] || "更新"}
            subtitle={`${dayText(x.since)}開始，滑了 ${numText(x.n)} 次${x.first === null ? "" : `；剛打開等 ${numText(x.first)} 秒`}`}
            right={
              <View style={{ alignItems: "flex-end" }}>
                <Text variant="headline" style={x.bad ? { color: c.danger } : undefined}>{`${x.half}%`}</Text>
                <Text variant="caption" tone="muted" style={x.bad ? { color: c.danger } : undefined}>
                  {x.bad ? "變慢了" : `${x.slow}% 太慢`}
                </Text>
              </View>
            }
          />
        ))}
        <Text variant="caption" tone="muted">
          大的數字：滑到下一支，半秒內就動的比例，越高越順。「太慢」是等超過 1.2 秒，或等不到就滑走。
        </Text>
      </Card>
    </Section>
  );
}
