/** 網站健康：最上面一句話，下面一排燈；再下面是速度、錯誤、自動做的事、每一款 App。 */
import { useRef } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useLayout, useTheme } from "@kit/theme";
import { Card, ErrorView, Icon, SkeletonRows, Text } from "@kit/ui";
import type { HealthPage, Light } from "@shared/ops.ts";
import { agoText } from "@shared/time.ts";
import { AdminScreen } from "../screen.tsx";
import { Apps } from "./apps.tsx";
import { Checks } from "./checks.tsx";
import { Errors } from "./errors.tsx";
import { HEALTH } from "./part.ts";
import { Speeds } from "./speeds.tsx";
import { Work } from "./work.tsx";

export default function Health() {
  const { sp } = useTheme();
  const { width } = useLayout();
  const { data, fail, loading, reload } = useApi<HealthPage>(HEALTH, { fresh: 0, poll: 60 });
  const spots = useRef<Record<string, unknown>>({});
  const jump = (key: string) => ((spots.current[key] ?? spots.current.errors) as HTMLElement | null)?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  const spot = (key: string) => (v: unknown) => void (spots.current[key] = v);
  const two = width >= 860;
  if (!data) return <AdminScreen code="health" onRefresh={reload}>{loading ? <SkeletonRows /> : <ErrorView fail={fail!} onRetry={reload} />}</AdminScreen>;
  const col = { ...(two ? { flex: 1 } : null), minWidth: 0, gap: sp(18) };
  return (
    <AdminScreen code="health" onRefresh={reload}>
      <Big list={data.checks.map((c) => c.state)} at={data.at} />
      <View style={{ flexDirection: two ? "row" : "column", gap: sp(18), alignItems: two ? "flex-start" : "stretch" }}>
        <View style={col}>
          <Checks list={data.checks} jump={jump} />
          <View ref={spot("apps")}>
            <Apps list={data.apps} />
          </View>
          <View ref={spot("speed")}>
            <Speeds list={data.speed} mishaps={data.mishaps} />
          </View>
        </View>
        <View style={col}>
          <View ref={spot("errors")}>
            <Errors list={data.errors} />
          </View>
          <View ref={spot("work")}>
            <Work crons={data.crons} jobs={data.jobs} />
          </View>
        </View>
      </View>
    </AdminScreen>
  );
}
function Big({ list, at }: { list: Light[]; at: string }) {
  const { c, sz, sp } = useTheme();
  const bad = list.filter((s) => s === "bad").length;
  const look = list.filter((s) => s === "warn").length;
  const n = bad + look;
  const [bg, ink] = bad ? [c.dangerSoft, c.danger] : look ? [c.warningSoft, c.warning] : [c.successSoft, c.success];
  return (
    <Card style={{ flexDirection: "row", alignItems: "center", gap: sp(14) }}>
      <View style={{ width: sz(56), height: sz(56), borderRadius: 20, backgroundColor: bg, alignItems: "center", justifyContent: "center" }}>
        <Icon name={n ? "ph-warning-fill" : "ph-shield-check-fill"} size={32} color={ink} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="title">{n ? `有 ${n} 件事要看一下` : "一切正常"}</Text>
        <Text variant="callout" tone="muted">
          {agoText(at)}看的，每分鐘會自己更新
        </Text>
      </View>
    </Card>
  );
}
