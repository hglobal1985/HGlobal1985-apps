/** 誰在什麼時候改了哪個檔案；一次動很多個的併成一列，捲到底自己接著載。 */
import { View } from "react-native";
import { useMore } from "@kit/data";
import { useTheme } from "@kit/theme";
import { EmptyState, ErrorView, List, SkeletonRows, Text } from "@kit/ui";
import type { DepotLog } from "@shared/depot.ts";
import { whenText } from "@shared/time.ts";
import { DEPOT_API } from "./part.ts";

export function Changes() {
  const { items, fail, loading, more, loadingMore, reload } = useMore<DepotLog>(`${DEPOT_API}/log`, { fresh: 0 });
  if (loading) return <SkeletonRows />;
  if (fail && !items.length) return <ErrorView fail={fail} onRetry={reload} />;
  return (
    <List
      items={items}
      keyOf={(x) => String(x.id)}
      rowHeight={76}
      render={(x) => <Row x={x} />}
      more={more}
      footer={loadingMore ? <SkeletonRows /> : null}
      empty={<EmptyState icon="ph-clock-counter-clockwise-bold" title="還沒有紀錄" body="有人放檔案、改標籤、刪檔案，這裡就看得到。" />}
    />
  );
}
function Row({ x }: { x: DepotLog }) {
  const { c, sp } = useTheme();
  return (
    <View style={{ paddingVertical: sp(11), borderBottomWidth: 1, borderColor: c.border, gap: 2 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", columnGap: sp(10) }}>
        <Text variant="callout" tone="muted" style={{ flexShrink: 1 }}>
          {x.by}・{x.say}
        </Text>
        <Text variant="caption" tone="muted">
          {whenText(x.at)}
        </Text>
      </View>
      {x.detail ? <Text lines={3}>{x.detail}</Text> : null}
    </View>
  );
}
