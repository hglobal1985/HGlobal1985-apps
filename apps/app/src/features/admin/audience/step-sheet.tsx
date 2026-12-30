/** 調一種：六段（不出現～三倍）或固定幾支；上面馬上看得到會變幾支、是誰讓出來的。 */
import { useMemo } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet, Check, SegmentTabs, Stepper, Text } from "@kit/ui";
import { reelItems, reelPlan } from "@shared/audience.ts";
import { WATCH_LABEL } from "@shared/member.ts";
import { giveWay, maxOf, setWant, TOPIC_STEPS, type TopicWant } from "@shared/topics.ts";
import type { Part } from "./part.ts";

export default function StepSheet({ book, doc, kind, edit, id, onClose }: Part & { id: string; onClose: () => void }) {
  const { c, sp, sz } = useTheme();
  const items = useMemo(() => reelItems(book, doc, kind), [book, doc, kind]);
  const row = reelPlan(book, doc, kind).rows.find((r) => r.group.id === id)!;
  const want = doc.topics.set[kind][id];
  const way = giveWay(doc.topics, kind, items, id);
  const most = maxOf(doc.topics, kind, items, id);
  const put = (w: TopicWant | null) => edit((d) => ({ ...d, topics: setWant(d.topics, kind, id, w) }));
  const fixed = !!want && "n" in want && want.n > 0;
  return (
    <BottomSheet title={row.group.name} subtitle={`給「${WATCH_LABEL[kind]}」看的短影音`} closeLabel="好" onClose={onClose}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(14), backgroundColor: c.surfaceMuted, borderRadius: 18, padding: sp(14) }}>
        <View style={{ width: sz(22), height: sz(22), borderRadius: 7, backgroundColor: row.group.color }} />
        <View style={{ flex: 1 }}>
          <Text variant="title">
            滑 100 支，看到 {row.n} 支
          </Text>
          <Text variant="caption" tone="muted">
            平常是 {row.base} 支{way ? `。${way.dir === "from" ? "多出來的位置是" : "空出來的位置給"}${way.names.join("、")}${way.dir === "from" ? "讓的" : ""}` : ""}
          </Text>
        </View>
      </View>
      <SegmentTabs options={TOPIC_STEPS.map((s) => ({ key: String(s.x), label: s.label }))} value={fixed ? "" : String(!want ? 1 : "x" in want ? want.x : 0)} onChange={(k) => put({ x: Number(k) })} />
      <Check label="固定幾支" sub="不管影片變多變少，都是這個數字" value={fixed} onChange={(on) => put(on ? { n: Math.max(1, Math.min(row.n || 10, most)) } : null)} />
      {fixed ? <Stepper label="每 100 支裡面" value={want.n} min={1} max={most} unit="支" onChange={(n) => put({ n })} /> : null}
      <Text variant="caption" tone="muted">
        改了要回到前一頁按「發布」才會生效。
      </Text>
    </BottomSheet>
  );
}
