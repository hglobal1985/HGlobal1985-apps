/** 我收藏的 AI 回答：放在「我的收藏」最下面，按一題在原地展開。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, mutate, useApi } from "@kit/data";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, Card, flashText, Icon, Press, Section, shareIcon, shareLink, Text } from "@kit/ui";
import type { KeptAsk } from "@shared/asks.ts";
import { whenText } from "@shared/time.ts";

const PATH = "/ask/kept";
type Kept = { items: KeptAsk[] };
export default function KeptAsks() {
  const { data } = useApi<Kept>(PATH, { fresh: 20 });
  const [open, setOpen] = useState<string | null>(null);
  if (!data?.items.length) return null;
  const drop = (x: KeptAsk) =>
    void mutate<Kept>(PATH, (d) => ({ items: d.items.filter((y) => y.id !== x.id) }), () => api("PUT", `/ask/keep/${x.id}`, { on: false })).then(
      () => flashText("拿掉了", "good"),
      (e) => flashText(errorText(e), "bad"),
    );
  return (
    <Section title="AI 的回答" icon="ph-sparkle" count={data.items.length}>
      <Card gap={0}>
        {data.items.map((x, i) => (
          <One key={x.id} x={x} first={!i} open={open === x.id} onOpen={() => setOpen(open === x.id ? null : x.id)} onDrop={() => drop(x)} />
        ))}
      </Card>
    </Section>
  );
}
function One({ x, first, open, onOpen, onDrop }: { x: KeptAsk; first: boolean; open: boolean; onOpen: () => void; onDrop: () => void }) {
  const { c, sp, sz } = useTheme();
  return (
    <View style={{ borderTopWidth: first ? 0 : 1, borderColor: c.border }}>
      <Press label={`${open ? "收起" : "看回答"}：${x.question}`} aria-expanded={open} squeeze="row" onPress={onOpen} style={{ minHeight: sz(56), flexDirection: "row", alignItems: "center", gap: sp(10), paddingVertical: sp(10) }}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text bold lines={open ? undefined : 2}>
            {x.question}
          </Text>
          <Text variant="caption" tone="muted" lines={1}>
            {`${x.name}・${whenText(x.at)}`}
          </Text>
        </View>
        <Icon name={open ? "chevron-up" : "chevron-down"} size={20} color={c.textMuted} />
      </Press>
      {open ? (
        <View style={{ gap: sp(12), paddingBottom: sp(14) }}>
          <Text selectable>{x.answer}</Text>
          <Text variant="callout" bold tone="warning">
            AI 整理的，不是本人回覆
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
            {x.path ? <Button size="small" variant="secondary" icon="chatbubbles-outline" label="再去問" onPress={() => go(x.path)} /> : null}
            {x.path ? <Button size="small" variant="secondary" icon={shareIcon()} label="分享" onPress={() => void shareLink({ title: x.question, url: x.path, text: `${x.question}\n\n${x.answer}\n\n（AI 整理的，不是本人回覆）` })} /> : null}
            <Button size="small" variant="secondary" icon="heart-dislike-outline" label="拿掉" onPress={onDrop} />
          </View>
        </View>
      ) : null}
    </View>
  );
}
