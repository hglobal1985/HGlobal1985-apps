/** 依類別找：分類、品牌、獎銜、傳統職業、哪裡辦的，一次挑一種。數字是有幾個教材；「哪裡辦的」是有幾門課。 */
import { useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { BottomSheet, Chips, EmptyState, ErrorView, SegmentTabs, SheetScroll, SkeletonRows, Text, useSheetDismiss } from "@kit/ui";
import { ALL_CENTERS, HQ_UNIT } from "@shared/where.ts";
import { pickHref, PICK_KINDS, type PickGroup, type PickKind } from "@shared/walk/find.ts";

export default function PickSheet({ onClose }: { onClose: () => void }) {
  return (
    <BottomSheet title="依類別找" tall onClose={onClose}>
      <Body />
    </BottomSheet>
  );
}
function Body() {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const { data, fail, loading, reload } = useApi<{ groups: PickGroup[] }>("/find/picks", { fresh: 300 });
  const [kind, setKind] = useState<PickKind>("cat");
  if (loading) return <SkeletonRows count={5} picture={false} />;
  if (!data) return <ErrorView fail={fail} onRetry={reload} />;
  const now = data.groups.find((g) => g.kind === kind) ?? data.groups[0];
  if (!now) return <EmptyState title="還沒有可以挑的類別" />;
  const chips = (items: PickGroup["items"]) => <Chips value={null} onChange={(v) => close(() => go(pickHref(now.kind, v)))} options={items.map((x) => ({ key: x.value, label: x.label, count: x.n }))} />;
  const big = (x: PickGroup["items"][number]) => now.kind === "place" && (x.value === HQ_UNIT || x.value === ALL_CENTERS);
  const [first, rest] = [now.items.filter(big), now.items.filter((x) => !big(x))];
  return (
    <>
      <SegmentTabs value={now.kind} onChange={setKind} perRow={4} options={data.groups.map((g) => ({ key: g.kind, label: PICK_KINDS[g.kind] }))} />
      <SheetScroll>
        <View style={{ gap: sp(12) }}>
          {first.length ? chips(first) : null}
          {first.length && rest.length ? (
            <Text variant="callout" bold>
              再選哪一個中心
            </Text>
          ) : null}
          {rest.length ? chips(rest) : null}
        </View>
      </SheetScroll>
    </>
  );
}
