/** 一整個系列、一門課、一個中心：做好幾支、先做哪一組。 */
import { useMemo, useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { EmptyState, ErrorView, Field, List, Press, ProgressBar, SkeletonRows, Text } from "@kit/ui";
import type { SpeechGroup } from "@shared/speech.ts";
import { norm } from "@shared/text.ts";
import { BASE } from "./part.ts";

export function Groups({ by, onOpen }: { by: string; onOpen: (g: SpeechGroup) => void }) {
  const { c, sp } = useTheme();
  const { data, fail, loading, reload } = useApi<{ items: SpeechGroup[] }>(`${BASE}/groups?by=${by}`, { fresh: 0 });
  const [q, setQ] = useState("");
  const items = useMemo(() => (data?.items ?? []).filter((g) => !q || norm(g.title + g.sub).includes(norm(q))), [data, q]);
  if (loading && !data) return <SkeletonRows />;
  if (!data) return <ErrorView compact fail={fail!} onRetry={reload} />;
  return (
    <View style={{ gap: sp(12) }}>
      {data.items.length > 8 ? <Field kind="search" value={q} onChange={setQ} placeholder="找名稱" /> : null}
      <List
        items={items}
        keyOf={(g) => g.id}
        rowHeight={80}
        empty={<EmptyState compact icon="ph-closed-captioning" title="沒有找到" body="換個說法找找看。" />}
        render={(g) => (
          <Press squeeze="row" onPress={() => onOpen(g)} label={`${g.title}，做好 ${g.done} 支，一共 ${g.n} 支`} style={{ paddingVertical: sp(11), gap: sp(5), borderBottomWidth: 1, borderColor: c.border }}>
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: sp(8) }}>
              <Text bold lines={2} style={{ flex: 1 }}>
                {g.title}
              </Text>
              <Text variant="callout" bold tone={g.done >= g.n ? "success" : "default"}>
                {g.done >= g.n ? `${g.n} 支都好了` : `${g.done}／${g.n} 支`}
              </Text>
            </View>
            <ProgressBar value={g.n ? g.done / g.n : 0} height={5} label="做好幾成" />
            {g.sub || g.busy || g.failed ? (
              <Text variant="caption" tone="muted" lines={1}>
                {[g.sub, g.busy ? `${g.busy} 支在排隊` : "", g.failed ? `${g.failed} 支沒做成` : ""].filter(Boolean).join("・")}
              </Text>
            ) : null}
          </Press>
        )}
      />
    </View>
  );
}
