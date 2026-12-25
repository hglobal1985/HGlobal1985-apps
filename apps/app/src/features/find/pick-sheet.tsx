/** 依類別找：分類、品牌、獎銜、職稱，一次挑一種。數字是有幾個教材。 */
import { useState } from "react";
import { useApi } from "@kit/data";
import { go } from "@kit/layers";
import { BottomSheet, Chips, EmptyState, ErrorView, SegmentTabs, SheetScroll, SkeletonRows, useSheetDismiss } from "@kit/ui";
import { PICK_KINDS, type PickGroup, type PickKind } from "@shared/walk/find.ts";

export const pickHref = (kind: PickKind, value: string): string => `/find?by=${kind}&value=${encodeURIComponent(value)}`;
export default function PickSheet({ onClose }: { onClose: () => void }) {
  return (
    <BottomSheet title="依類別找" tall onClose={onClose}>
      <Body />
    </BottomSheet>
  );
}
function Body() {
  const close = useSheetDismiss();
  const { data, fail, loading, reload } = useApi<{ groups: PickGroup[] }>("/find/picks", { fresh: 300 });
  const [kind, setKind] = useState<PickKind>("cat");
  if (loading) return <SkeletonRows count={5} picture={false} />;
  if (!data) return <ErrorView fail={fail} onRetry={reload} />;
  const now = data.groups.find((g) => g.kind === kind) ?? data.groups[0];
  if (!now) return <EmptyState title="還沒有可以挑的類別" />;
  return (
    <>
      <SegmentTabs value={now.kind} onChange={setKind} perRow={4} options={data.groups.map((g) => ({ key: g.kind, label: PICK_KINDS[g.kind] }))} />
      <SheetScroll>
        <Chips value={null} onChange={(v) => close(() => go(pickHref(now.kind, v)))} options={now.items.map((x) => ({ key: x.value, label: x.label, count: x.n }))} />
      </SheetScroll>
    </>
  );
}
