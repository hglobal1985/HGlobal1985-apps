/** 課程庫有多大、每個系列幾小時；還有其他到現在一共的數字。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Button, Card, CardGrid, Section, Text } from "@kit/ui";
import { numText, type StatsPage } from "@shared/stats.ts";
import { Meters } from "../parts/meters.tsx";

const FIRST = 6;
type Num = { label: string; n: number; unit: string };
function Nums({ list }: { list: readonly Num[] }) {
  return (
    <CardGrid min={92} max={4} gap={14}>
      {list.map((x) => (
        <View key={x.label}>
          <Text variant="caption" tone="muted" lines={1}>
            {x.label}
          </Text>
          <Text variant="headline">
            {numText(x.n)}
            <Text variant="caption" tone="muted">
              {" "}
              {x.unit}
            </Text>
          </Text>
        </View>
      ))}
    </CardGrid>
  );
}
export function Library({ p }: { p: StatsPage }) {
  const { sp } = useTheme();
  const [more, setMore] = useState(false);
  const l = p.library;
  const list = l.bySeries.filter((s) => s.courses > 0);
  return (
    <Section title="課程庫" look="plain">
      <Card style={{ gap: sp(14) }}>
        <Nums
          list={[
            { label: "上架的課程", n: l.courses, unit: "堂" }, { label: "教材", n: l.lessons, unit: "支" }, { label: "全部看完要", n: l.hours, unit: "小時" }, { label: "系列", n: l.series, unit: "個" }, { label: "辦課的中心", n: l.centers, unit: "個" }, { label: "草稿", n: l.draft, unit: "堂" },
            ...(l.archived ? [{ label: "收起來的", n: l.archived, unit: "堂" }] : []),
          ]}
        />
        {list.length ? (
          <View>
            <Text variant="callout" bold>
              每個系列幾小時
            </Text>
            <Meters list={(more ? list : list.slice(0, FIRST)).map((s) => ({ key: s.id || "-", label: s.name, v: s.hours, say: `${numText(s.hours)} 小時`, sub: `${numText(s.courses)} 堂、${numText(s.lessons)} 支`, path: s.path || null }))} max={list[0]!.hours} />
            {list.length > FIRST ? <Button variant="ghost" label={more ? "收起來" : `看全部 ${list.length} 個系列`} onPress={() => setMore(!more)} /> : null}
          </View>
        ) : null}
      </Card>
    </Section>
  );
}
export function More({ p }: { p: StatsPage }) {
  if (!p.more.length) return null;
  return (
    <Section title="到現在一共" look="plain">
      <Card gap={0}>
        <Nums list={p.more} />
        <Text variant="caption" tone="muted">
          每天凌晨數一次。
        </Text>
      </Card>
    </Section>
  );
}
