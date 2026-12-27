/** 雲端花費：這一期多花了多少、會多花錢的開關、每天花在哪、每一種服務用掉幾成；自動暫停了可以在這裡恢復。 */
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useLayout, useTheme } from "@kit/theme";
import { Card, ErrorView, Icon, SkeletonRows, Text } from "@kit/ui";
import { type CostPage, twdText } from "@shared/cost.ts";
import { agoText } from "@shared/time.ts";
import { AdminScreen } from "../screen.tsx";
import { Alerts } from "./alerts.tsx";
import { Daily } from "./daily.tsx";
import { Databases, Items, Others } from "./items.tsx";
import { COST, short } from "./part.ts";
import { Setup } from "./setup.tsx";
import { Spend } from "./spend.tsx";

export default function Cost() {
  const { sp } = useTheme();
  const { width } = useLayout();
  const { data, fail, loading, reload } = useApi<CostPage>(COST, { fresh: 0, poll: 300 });
  const two = width >= 860;
  if (!data) return <AdminScreen code="cost" onRefresh={reload}>{loading ? <SkeletonRows /> : <ErrorView fail={fail!} onRetry={reload} />}</AdminScreen>;
  const col = { ...(two ? { flex: 1 } : null), minWidth: 0, gap: sp(18) };
  const some = data.items.length > 0;
  return (
    <AdminScreen code="cost" onRefresh={reload}>
      <Alerts p={data} />
      <View style={{ flexDirection: two ? "row" : "column", gap: sp(18), alignItems: two ? "flex-start" : "stretch" }}>
        <View style={col}>
          {some ? <Big p={data} /> : null}
          <Spend items={data.items} />
          {some ? <Daily p={data} /> : null}
          <Databases list={data.dbs} />
          <Setup p={data} />
        </View>
        <View style={col}>
          {some ? <Items list={data.items} /> : null}
          <Others list={data.others} />
        </View>
      </View>
    </AdminScreen>
  );
}
function Big({ p }: { p: CostPage }) {
  const { c, sz, sp } = useTheme();
  const { from, to, nth, total } = p.cycle;
  const guess = p.guess !== null && p.guess - p.usd > 0.03 ? `照這個速度，到${short(to)}大約多花 ${twdText(p.guess)}。` : "";
  return (
    <Card style={{ flexDirection: "row", alignItems: "center", gap: sp(14) }}>
      <View style={{ width: sz(56), height: sz(56), borderRadius: 20, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}>
        <Icon name="ph-coins-fill" size={32} color={c.accentText} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text variant="callout" tone="muted">
          這一期多花了
        </Text>
        <Text variant="display">{twdText(p.usd)}</Text>
        <Text variant="caption" tone="muted">
          {short(from)}到{short(to)}，今天第 {nth} 天（共 {total} 天）。{guess}固定月費 {p.planUsd} 美元（約 {twdText(p.planUsd)}）另外算。
        </Text>
        {p.at ? (
          <Text variant="caption" tone="muted">
            {agoText(p.at)}查到的；金額是估計，帳單以 Cloudflare 為準。
          </Text>
        ) : null}
      </View>
    </Card>
  );
}
