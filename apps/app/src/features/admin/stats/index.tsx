/** 全站統計：來了多少人、做了什麼、幾點最多、大家在看什麼、從哪裡來、課程庫多大。 */
import { useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useViewer } from "@kit/session";
import { useLayout, useTheme } from "@kit/theme";
import { ErrorView, SegmentTabs, SkeletonRows, Text } from "@kit/ui";
import { PERIODS, type Period, type StatsPage } from "@shared/stats.ts";
import { dayText } from "@shared/time.ts";
import { AdminScreen } from "../screen.tsx";
import { From } from "./from.tsx";
import { Hours } from "./hours.tsx";
import { Library, More } from "./library.tsx";
import { Now } from "./now.tsx";
import { Own } from "./own.tsx";
import { statsAt } from "./part.ts";
import { Regulars } from "./people.tsx";
import { Top } from "./top.tsx";

export default function Stats() {
  const { sp, sz } = useTheme();
  const { width } = useLayout();
  const boss = useViewer()?.roles.some((r) => r.role === "super_admin") ?? false;
  const [days, setDays] = useState<Period>(7);
  const [self, setSelf] = useState(false);
  const { data, fail, loading, reload } = useApi<StatsPage>(statsAt(days, self), { fresh: 30, poll: 60, keep: true });
  const two = width >= sz(860);
  const col = { ...(two ? { flex: 1 } : null), minWidth: 0, gap: sp(20) };
  // 剛搬到新網站，紀錄還不滿這段時間：說清楚從哪天開始有。
  const young = data?.since && data.since > (data.lines[0]?.days.at(-data.days)?.day ?? "") ? data.since : null;
  return (
    <AdminScreen code="stats" onRefresh={reload}>
      <View style={{ width: "100%", maxWidth: sz(560) }}>
        <SegmentTabs perRow={4} options={PERIODS.map((d) => ({ key: String(d), label: d === 1 ? "今天" : `${d} 天` }))} value={String(days)} onChange={(v) => setDays(Number(v) as Period)} />
      </View>
      {data ? (
        <View style={{ flexDirection: two ? "row" : "column", gap: sp(20), alignItems: two ? "flex-start" : "stretch", opacity: loading && data.days !== days ? 0.6 : 1 }}>
          <View style={col}>
            <Now p={data} cols={(two ? width / 2 : width) >= sz(500) ? 5 : 2} />
            {young ? (
              <Text variant="caption" tone="muted">
                「來過的人」從{dayText(young)}開始有紀錄。
              </Text>
            ) : null}
            <Hours p={data} />
            <From p={data} />
            {two ? <Library p={data} /> : null}
          </View>
          <View style={col}>
            <Top days={days} self={self} />
            <Regulars p={data} />
            {two ? null : <Library p={data} />}
            <More p={data} />
            {boss ? <Own self={self} setSelf={setSelf} /> : null}
          </View>
        </View>
      ) : loading ? (
        <SkeletonRows />
      ) : (
        <ErrorView fail={fail!} onRetry={reload} />
      )}
    </AdminScreen>
  );
}
