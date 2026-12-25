/** 大家在看什麼：課程、影片、系列、中心…的排行，可以看這段時間，或到現在一共。 */
import { useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Avatar, Button, Card, Chips, EmptyState, ErrorLine, Img, SegmentTabs, Section, SkeletonRows, Text } from "@kit/ui";
import { numText, type Period, periodText, TOPS, type TopItem, type TopKind, type TopPage } from "@shared/stats.ts";
import { Meters } from "../parts/meters.tsx";

const FIRST = 8;
export function Top({ days, self }: { days: Period; self: boolean }) {
  const { sp } = useTheme();
  const [kind, setKind] = useState<TopKind>("course");
  const [span, setSpan] = useState<"now" | "ever">("now");
  const [more, setMore] = useState(false);
  // 每一個功能用了幾次只記最近 90 天，沒有「到現在一共」。
  const ever = span === "ever" && kind !== "page";
  const { data, error, reload } = useApi<TopPage>(`/admin/stats/top?kind=${kind}&${ever ? "all=1" : `days=${days}${self ? "&self=1" : ""}`}`, { fresh: 60 });
  const items = data?.items ?? [];
  return (
    <Section title="大家在看什麼" look="plain">
      <Chips options={TOPS.map((t) => ({ key: t.key, label: t.label }))} value={kind} onChange={(k) => (setKind(k), setMore(false))} />
      <SegmentTabs options={[{ key: "now", label: periodText(days) }, { key: "ever", label: "到現在一共", off: kind === "page" ? "每個功能用幾次，只記最近 90 天" : undefined }]} value={ever ? "ever" : "now"} onChange={setSpan} />
      <Card gap={0}>
        {data ? (
          items.length ? (
            <Meters list={items.slice(0, more ? items.length : FIRST).map((x, i) => ({ key: x.id, label: x.title, v: x.n, say: `${numText(x.n)} ${data.unit}`, sub: [x.sub, x.note].filter(Boolean).join("・"), path: x.path, lead: <Lead x={x} nth={i + 1} /> }))} max={items[0]!.n} />
          ) : (
            <EmptyState icon="ph-chart-bar-fill" title={`${ever ? "到現在" : periodText(days)}還沒有`} />
          )
        ) : error ? (
          <ErrorLine message={error} onRetry={reload} />
        ) : (
          <SkeletonRows />
        )}
        {items.length > FIRST ? (
          <View style={{ paddingTop: sp(8) }}>
            <Button variant="ghost" label={more ? "收起來" : `看前 ${items.length} 名`} onPress={() => setMore(!more)} />
          </View>
        ) : null}
      </Card>
    </Section>
  );
}
/** 名次＋封面；人物、夥伴頻道是頭像，品牌、中心、功能沒有圖。 */
function Lead({ x, nth }: { x: TopItem; nth: number }) {
  const { sz, sp } = useTheme();
  const kind = x.id.split(":")[0]!;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
      <Text variant="callout" bold tone={nth <= 3 ? "accent" : "muted"} center style={{ minWidth: sz(22) }}>
        {nth}
      </Text>
      {kind === "person" || kind === "channel" ? (
        <Avatar name={x.title} src={x.pic} size={44} />
      ) : ["course", "lesson", "play", "series"].includes(kind) ? (
        <View style={{ width: sz(56) }}>
          <Img src={x.pic} w={sz(56)} ratio={16 / 9} radius={8} />
        </View>
      ) : null}
    </View>
  );
}
