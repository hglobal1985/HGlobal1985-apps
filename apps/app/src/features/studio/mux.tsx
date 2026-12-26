/** Mux 影片庫的清單：後台那一頁和「從 Mux 挑」用同一份。沒辦法用的灰掉並寫原因。 */
import { useMemo, useState, type ReactNode } from "react";
import { View } from "react-native";
import { useMore } from "@kit/data";
import { useTheme } from "@kit/theme";
import { EmptyState, ErrorView, Field, Icon, Img, List, Press, SkeletonRows, Text } from "@kit/ui";
import type { MuxItem, MuxPage } from "@shared/cover-ai.ts";
import { clock, dayText } from "@shared/time.ts";
import { Center } from "./cover-tile.tsx";

export function MuxList({ onPick, right }: { onPick: (x: MuxItem) => void; right?: (x: MuxItem) => ReactNode }) {
  const { sp } = useTheme();
  const [q, setQ] = useState("");
  const { items, first, fail, loading, more, loadingMore, reload } = useMore<MuxItem, MuxPage>("/admin/mux", { fresh: 60 });
  const word = q.trim().toLowerCase();
  const list = useMemo(() => items.filter((x) => !word || x.title.toLowerCase().includes(word)), [items, word]);
  if (loading) return <SkeletonRows />;
  if (fail && !items.length) return <ErrorView fail={fail} onRetry={reload} />;
  if (first && !first.ready) return <EmptyState icon="ph-film-strip-fill" title="還沒接上 Mux" body="Mux 的鑰匙設定好以後，影片會列在這裡。" />;
  return (
    <View style={{ gap: sp(12) }}>
      <Field kind="search" label="找影片" value={q} onChange={setQ} placeholder="影片名稱" clearable />
      <List
        items={list}
        keyOf={(x, i) => x.ref ?? `${x.title}${x.at ?? i}`}
        gap={sp(8)}
        rowHeight={92}
        render={(x) => <Row x={x} onPick={onPick} right={right?.(x)} />}
        more={more}
        footer={loadingMore ? <SkeletonRows count={2} /> : null}
        empty={<EmptyState icon="ph-film-strip-fill" title={word ? "找不到" : "還沒有影片"} body={word ? (more ? "往下捲會繼續載入更多影片。" : "換個字試試。") : "上傳到 Mux 的影片會列在這裡。"} />}
      />
    </View>
  );
}
function Row({ x, onPick, right }: { x: MuxItem; onPick: (x: MuxItem) => void; right?: ReactNode }) {
  const { c, sp } = useTheme();
  const sub = [clock(x.seconds), x.at ? dayText(x.at.slice(0, 10)) : ""].filter(Boolean).join("・");
  return (
    <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: c.surface, borderRadius: 16, borderWidth: 1, borderColor: c.border }}>
      <Press squeeze="row" disabled={!!x.why} label={`${x.title}，${x.why ?? sub}`} onPress={() => onPick(x)} style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: sp(12), padding: sp(8) }}>
        <View style={{ width: 112, opacity: x.why ? 0.5 : 1 }}>
          <Img src={x.pic} w={130} ratio={16 / 9} radius={10} fallback={<Center><Icon name="ph-film-strip-fill" size={24} color={c.textMuted} /></Center>} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text variant="callout" bold lines={2} tone={x.why ? "muted" : "default"}>
            {x.title}
          </Text>
          <Text variant="caption" tone="muted" lines={1}>
            {sub}
          </Text>
          {x.why || x.used.length ? (
            <Text variant="caption" tone={x.why ? "warning" : "accent"} lines={2}>
              {x.why ?? `已經放在：${x.used[0]!.title}${x.used.length > 1 ? ` 等 ${x.used.length} 堂` : ""}`}
            </Text>
          ) : null}
        </View>
      </Press>
      {right}
    </View>
  );
}
