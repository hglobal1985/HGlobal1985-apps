/** 短影音成效：哪些大家愛看、哪些一出現就被滑走、幾秒開始播；可以直接調少。 */
import { useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useLayout, useTheme } from "@kit/theme";
import { Button, Card, Chips, ErrorView, lazyPart, ListRow, Section, SegmentTabs, SkeletonRows, SwitchRow, Text } from "@kit/ui";
import { type ReelStatsPage, STAT_DAYS, type StatDays } from "@shared/reel-stats.ts";
import { numText } from "@shared/stats.ts";
import { dayText } from "@shared/time.ts";
import { DayBars } from "../parts/day-bars.tsx";
import { HourBars } from "../parts/hour-bars.tsx";
import { AdminScreen } from "../screen.tsx";
import { askOf, REELS_STATS, spanText, type Who } from "./part.ts";
import { Ranks } from "./ranks.tsx";
import { Leave, Mix, Tags, Topics } from "./react.tsx";
import { Smooth } from "./smooth.tsx";
import { Start } from "./start.tsx";
import { Sum, Tip } from "./sum.tsx";

const NeverSheet = lazyPart(() => import("./never-sheet"));
/** 上面那一排用短的名字，手機一列放得下。 */
const WHO: { key: Who; label: string }[] = [{ key: "all", label: "大家" }, { key: "partner", label: "經營者" }, { key: "consumer", label: "消費者" }, { key: "outsider", label: "無會員" }, { key: "guest", label: "沒登入" }];
export default function ReelsStats() {
  const { sp, sz } = useTheme();
  const { width } = useLayout();
  const [days, setDays] = useState<StatDays>(7);
  const [who, setWho] = useState<Who>("all");
  const [self, setSelf] = useState(false);
  const [never, setNever] = useState(false);
  const ask = askOf(days, who, self);
  const path = REELS_STATS + ask;
  const { data: p, fail, loading, reload } = useApi<ReelStatsPage>(path, { fresh: 60, keep: true });
  const two = width >= sz(860);
  const col = { ...(two ? { flex: 1 } : null), minWidth: 0, gap: sp(20) };
  return (
    <AdminScreen code="reels-stats" onRefresh={reload}>
      <View style={{ width: "100%", maxWidth: sz(560), gap: sp(10) }}>
        <SegmentTabs perRow={4} options={STAT_DAYS.map((d) => ({ key: String(d), label: d ? `${d} 天` : "全部" }))} value={String(days)} onChange={(v) => setDays(Number(v) as StatDays)} />
        <Chips options={WHO} value={who} onChange={setWho} />
      </View>
      {p ? (
        <View style={{ flexDirection: two ? "row" : "column", gap: sp(20), alignItems: two ? "flex-start" : "stretch", opacity: loading ? 0.6 : 1 }}>
          <View style={col}>
            <Sum p={p} days={days} who={who} />
            {p.tip ? <Tip tip={p.tip} days={days} /> : null}
            <Ranks p={p} path={path} />
            <Tags p={p} />
          </View>
          <View style={col}>
            <Topics p={p} />
            <Leave p={p} />
            <Start p={p} />
            <Smooth p={p} />
            {p.total.shows ? (
              <Section title="什麼時候在滑" look="plain">
                <Card style={{ gap: sp(12) }}>
                  <HourBars key={ask} hours={p.hours} say={(n) => `滑 ${n} 支`} empty="" label="每個小時滑幾支" />
                </Card>
              </Section>
            ) : null}
            {p.daily.length > 1 ? <Daily key={ask} p={p} /> : null}
            <Mix p={p} />
            <Card gap={0}>
              <ListRow dense line title="還沒出現過的影片" subtitle={spanText(days)} onPress={() => setNever(true)} right={<Text variant="headline">{numText(p.never)} 支</Text>} />
              <SwitchRow label="把我自己滑的也算進來" sub="你測試時滑很多，平常先不算，數字才準" value={self} onChange={setSelf} />
              <Text variant="caption" tone="muted">
                「看完一整段」是這支短影音的片段看到九成以上。{p.since ? `從 ${dayText(p.since)} 開始有紀錄。` : ""}
              </Text>
            </Card>
            <Button variant="secondary" fullWidth icon="ph-sliders-horizontal-bold" label="調整短影音多推什麼" href="/admin/audience" />
          </View>
        </View>
      ) : loading ? (
        <SkeletonRows />
      ) : (
        <ErrorView fail={fail!} onRetry={reload} />
      )}
      {never && p ? <NeverSheet ask={ask} count={p.never} onClose={() => setNever(false)} /> : null}
    </AdminScreen>
  );
}
function Daily({ p }: { p: ReelStatsPage }) {
  const list = p.daily.slice(-45).map((d) => ({ day: d.day, v: d.shows, say: `${Number(d.day.slice(5, 7))}/${Number(d.day.slice(8))}：滑 ${numText(d.shows)} 支，看完 ${numText(d.fulls)} 次` }));
  const [pick, setPick] = useState(list.at(-1)!.day);
  return (
    <Section title="每天滑幾支" look="plain">
      <Card gap={8}>
        <Text variant="callout" bold aria-live="polite">
          {list.find((d) => d.day === pick)?.say}
        </Text>
        <DayBars days={list} pick={pick} onPick={setPick} label="每天滑幾支短影音" />
      </Card>
    </Section>
  );
}
