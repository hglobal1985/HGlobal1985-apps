/** 每一支的狀態：篩選、搜尋、一次五十筆。 */
import { useState } from "react";
import { View } from "react-native";
import { useMore } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Chips, EmptyState, ErrorView, Field, List, Pill, Press, ProgressBar, SkeletonRows, Text } from "@kit/ui";
import type { SpeechBoard, SpeechRow } from "@shared/speech.ts";
import { agoText } from "@shared/time.ts";
import { BASE, stateText, TONE } from "./part.ts";

/** 只看這一組的。 */
export type Only = { by: string; id: string; title: string };
type Filter = "all" | "busy" | "sound" | "bad" | "stopped" | "none" | "done";
export function Rows({ b, only, onAll, onOpen }: { b: SpeechBoard; only: Only | null; onAll: () => void; onOpen: (r: SpeechRow) => void }) {
  const { sp } = useTheme();
  const [state, setState] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const n = b.counts;
  const path = `${BASE}/list?${new URLSearchParams({ state, ...(q.trim() ? { q: q.trim() } : {}), ...(only ? { by: only.by, id: only.id } : {}) })}`;
  const { items, more, loading, fail, reload } = useMore<SpeechRow, { items: SpeechRow[]; next: string | null; total: number }>(path, { fresh: 0 });
  // 只看一組的時候，上面那幾個數字是全站的，會看不懂，就不放。
  const num = (x: number) => (only ? undefined : x);
  return (
    <View style={{ gap: sp(12) }}>
      {only ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
          <Text variant="callout" bold lines={1} style={{ flex: 1 }}>{`只看「${only.title}」`}</Text>
          <Button size="small" variant="secondary" label="看全部" onPress={onAll} />
        </View>
      ) : null}
      <Field kind="search" value={q} onChange={setQ} placeholder="找課程、影片、講者、檔名" />
      <Chips
        scroll
        options={[
          { key: "all" as Filter, label: "全部" },
          { key: "busy" as Filter, label: "進行中", count: num(n.queued + n.work + n.wait) },
          { key: "sound" as Filter, label: "等聲音", count: num(n.sound) },
          { key: "bad" as Filter, label: "沒做成", count: num(n.failed) },
          { key: "stopped" as Filter, label: "先停下來", count: num(n.stopped) },
          { key: "none" as Filter, label: "還沒做", count: num(n.none) },
          { key: "done" as Filter, label: "完成", count: num(n.done) },
        ]}
        value={state}
        onChange={setState}
      />
      {loading && !items.length ? (
        <SkeletonRows />
      ) : fail && !items.length ? (
        <ErrorView compact fail={fail} onRetry={reload} />
      ) : (
        <List items={items} keyOf={(r) => r.src} rowHeight={92} more={more} render={(r) => <Row r={r} onOpen={onOpen} />} empty={<EmptyState compact icon="ph-closed-captioning" title="沒有找到" body={q ? "換個說法找找看。" : "這一種目前沒有。"} />} />
      )}
    </View>
  );
}
function Row({ r, onOpen }: { r: SpeechRow; onOpen: (r: SpeechRow) => void }) {
  const { c, sp } = useTheme();
  const part = r.ready > 0 && r.ready < r.total;
  return (
    <Press squeeze="row" onPress={() => onOpen(r)} label={`${r.title}，${stateText(r)}`} style={{ paddingVertical: sp(11), gap: sp(4), borderBottomWidth: 1, borderColor: c.border }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
        <Text bold lines={2} style={{ flex: 1 }}>
          {r.title}
        </Text>
        <Pill label={stateText(r)} tone={TONE[r.state]} />
      </View>
      <Text variant="callout" tone="muted" lines={1}>
        {r.where}
      </Text>
      {part ? <ProgressBar value={r.ready / r.total} height={5} label="轉好幾成" /> : null}
      <Text variant="caption" tone="muted" lines={2}>
        {[r.total ? (part ? `轉好 ${r.ready}／${r.total} 分鐘` : `${r.total} 分鐘`) : "", r.state === "done" ? agoText(r.updatedAt) : r.note].filter(Boolean).join("・")}
      </Text>
    </Press>
  );
}
