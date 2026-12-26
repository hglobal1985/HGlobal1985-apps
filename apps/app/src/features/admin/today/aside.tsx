/** 右邊那一欄（手機在下面）：網站狀態、正在幫你做的事。 */
import { View } from "react-native";
import { useApi } from "@kit/data";
import { openOutside } from "@kit/layers";
import { useViewer } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Card, CountPill, Icon, ProgressBar, Text, type IconName } from "@kit/ui";
import type { Doing, SiteState } from "@shared/admin.ts";
import { canPage, pageOf } from "@shared/pages/index.ts";
import type { HomeworkNotices } from "@shared/talk.ts";
import { Badge } from "./card.tsx";

export function Aside({ site, doing, row }: { site: SiteState | null; doing: Doing[]; /** 三張小卡排成一排（手機、平板）。 */ row?: boolean }) {
  const { sp } = useTheme();
  const small = <SiteCards site={site} row={row} />;
  const work = doing.length ? (
    <View style={{ gap: sp(10) }}>
      <Text variant="headline">正在幫你做的事</Text>
      {doing.map((d) => (
        <DoingCard key={d.kind} d={d} />
      ))}
    </View>
  ) : null;
  return (
    <View style={{ gap: sp(22) }}>
      {row ? work : small}
      {row ? small : work}
      <Homework />
    </View>
  );
}
function SiteCards({ site, row }: { site: SiteState | null; row?: boolean }) {
  const { sp } = useTheme();
  if (!site) return null;
  return (
    <View style={{ gap: sp(10) }}>
      <Text variant="headline">網站狀態</Text>
      <View style={{ flexDirection: row ? "row" : "column", gap: sp(10) }}>
        <Tile row={row} code="health" icon="ph-lightning-fill" big={site.openSec === null ? "－" : `${site.openSec.toFixed(1)} 秒`} small="打開首頁" bad={(site.openSec ?? 0) > 3} />
        <Tile row={row} code="health" icon="ph-shield-check-fill" big={`${site.errors} 件`} small="今天的錯誤" bad={site.errors > 20} />
        <Tile row={row} code="cost" icon="ph-coins-fill" big={site.cost === null ? "－" : `${site.cost} 元`} small="今天多花的錢" bad={(site.cost ?? 0) > 100} />
      </View>
    </View>
  );
}
function Tile({ code, icon, big, small, bad, row }: { code: string; icon: IconName; big: string; small: string; bad: boolean; row?: boolean }) {
  const { c, sp } = useTheme();
  const viewer = useViewer();
  const page = canPage(viewer, code) ? pageOf(code) : undefined;
  const color = bad ? c.danger : c.accentText;
  return (
    <Card href={page?.path} label={`${small} ${big}`} style={row ? { flex: 1, minWidth: 0, gap: sp(4), padding: sp(12) } : { flexDirection: "row", alignItems: "center", gap: sp(14) }}>
      <Icon name={icon} size={row ? 22 : 26} color={color} />
      <View style={{ minWidth: 0 }}>
        <Text variant={row ? "headline" : "title"} lines={1} tone={bad ? "danger" : undefined}>
          {big}
        </Text>
        <Text variant="caption" tone="muted" lines={1}>
          {small}
        </Text>
      </View>
    </Card>
  );
}
/** 寰宇繳作業系統還有幾則沒看：只是看數字，讀不到、沒有新的就不出現。 */
function Homework() {
  const { c, sp } = useTheme();
  const { data } = useApi<HomeworkNotices>("/notices/homework", { fresh: 60 });
  const n = data?.ok ? data.items.filter((x) => !x.read).length : 0;
  if (!data || !n) return null;
  return (
    <Card onPress={() => openOutside(data.origin)} label={`寰宇繳作業系統有 ${n} 則還沒看`} style={{ flexDirection: "row", alignItems: "center", gap: sp(12) }}>
      <Icon name="ph-pencil-line" size={26} color={c.accentText} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text bold>寰宇繳作業系統</Text>
        <Text variant="caption" tone="muted" lines={2}>
          {data.items.find((x) => !x.read)!.title}
        </Text>
      </View>
      <CountPill count={n} tone="danger" />
    </Card>
  );
}
function DoingCard({ d }: { d: Doing }) {
  const { sp } = useTheme();
  const words = [`${d.done} / ${d.total}`, d.note, d.bad ? `${d.bad} 件停下來了` : ""].filter(Boolean).join("・");
  return (
    <Card style={{ flexDirection: "row", alignItems: "center", gap: sp(12) }}>
      <Badge t={{ icon: d.bad ? "ph-warning-fill" : "ph-arrows-clockwise-bold", tint: d.bad ? "red" : "green" }} />
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <Text bold lines={1}>
          {d.label}
        </Text>
        <Text variant="caption" tone={d.bad ? "danger" : "muted"} lines={2}>
          {words}
        </Text>
        <ProgressBar value={d.total ? d.done / d.total : 0} height={6} label={`${d.label}進度`} />
      </View>
    </Card>
  );
}
