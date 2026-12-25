/** 這段時間一次都沒有出現過的影片。 */
import { View } from "react-native";
import { useMore } from "@kit/data";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { BottomSheet, EmptyState, ErrorView, Img, List, ListRow, SkeletonRows, useSheetDismiss } from "@kit/ui";
import type { StatVideo } from "@shared/reel-stats.ts";
import { REELS_STATS } from "./part.ts";

export default function NeverSheet({ ask, count, onClose }: { ask: string; count: number; onClose: () => void }) {
  return (
    <BottomSheet title="還沒出現過的影片" subtitle={`${count} 支；新的、少出現的、大家看不到的都會在這裡`} tall onClose={onClose}>
      <Rows ask={ask} />
    </BottomSheet>
  );
}
function Rows({ ask }: { ask: string }) {
  const { sz } = useTheme();
  const close = useSheetDismiss();
  const { items, fail, loading, more, reload } = useMore<StatVideo>(`${REELS_STATS}/never${ask}`);
  if (fail && !items.length) return <ErrorView fail={fail} onRetry={reload} />;
  if (loading && !items.length) return <SkeletonRows />;
  return (
    <List
      items={items} keyOf={(v) => v.id} rowHeight={64} more={more} empty={<EmptyState compact icon="ph-film-slate-fill" title="每一支都出現過了" />}
      render={(v) => (
        <ListRow
          dense line title={v.title} subtitle={v.course}
          leading={<View style={{ width: sz(72) }}><Img src={v.pic} w={sz(72)} ratio={16 / 9} radius={8} /></View>}
          onPress={() => close(() => go(v.path))}
        />
      )}
    />
  );
}
