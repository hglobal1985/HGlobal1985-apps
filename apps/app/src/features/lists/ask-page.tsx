/** 「AI 問問題」（/me/lists/ask）：我收藏的 AI 回答自動集中在這一份，按一題在原地展開。只有自己看得到。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, mutate, useApi } from "@kit/data";
import { go } from "@kit/layers";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Button, Card, EmptyState, ErrorView, flashText, Icon, LoginPrompt, Press, Screen, shareIcon, shareLink, SkeletonRows, Text } from "@kit/ui";
import type { KeptAsk } from "@shared/asks.ts";
import { whenText } from "@shared/time.ts";
import { freshLists } from "./add.tsx";

const PATH = "/ask/kept";
type Kept = { items: KeptAsk[] };
export default function AskListPage() {
  const { viewer } = useSession();
  const { data, fail, loading, reload } = useApi<Kept>(viewer ? PATH : null, { fresh: 20 });
  const [open, setOpen] = useState<string | null>(null);
  const drop = (x: KeptAsk) =>
    void mutate<Kept>(PATH, (d) => ({ items: d.items.filter((y) => y.id !== x.id) }), () => api("PUT", `/ask/keep/${x.id}`, { on: false })).then(
      () => {
        flashText("拿掉了", "good");
        void freshLists();
      },
      (e) => flashText(errorText(e), "bad"),
    );
  return (
    <Screen title="AI 問問題" up="/me/lists" onRefresh={viewer ? reload : undefined}>
      {!viewer ? (
        <LoginPrompt title="登入後就能收藏" body="收藏的 AI 回答會集中在這裡。" icon="ph-bookmark-simple-bold" />
      ) : loading ? (
        <SkeletonRows count={6} picture={false} />
      ) : !data ? (
        <ErrorView fail={fail!} onRetry={reload} />
      ) : data.items.length ? (
        <Card gap={0}>
          {data.items.map((x, i) => (
            <One key={x.id} x={x} first={!i} open={open === x.id} onOpen={() => setOpen(open === x.id ? null : x.id)} onDrop={() => drop(x)} />
          ))}
        </Card>
      ) : (
        <EmptyState icon="ph-sparkle" title="還沒有收藏的回答" body="問 AI 之後，在回答下面按「收藏」，就會放到這裡。" />
      )}
    </Screen>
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
            <Button size="small" variant="secondary" icon="close" label="拿掉" onPress={onDrop} />
          </View>
        </View>
      ) : null}
    </View>
  );
}
