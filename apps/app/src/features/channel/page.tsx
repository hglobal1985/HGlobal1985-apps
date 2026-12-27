/** 找課的「LINE頻道」（/channel）：大家公開的照片、影片、文件排成一條牆，照你的喜好排，往下滑不停。 */
import { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import { useMore } from "@kit/data";
import { useRoom, useTheme } from "@kit/theme";
import { EmptyState, ErrorView, flashText, List, Screen, SkeletonRows } from "@kit/ui";
import type { ChannelCard } from "@shared/locker.ts";
import { useHeadName } from "../find/head-name.ts";
import { filePath, sharePath } from "../locker/core.ts";
import { ShareSheet } from "../share/share-button.tsx";
import { setLike } from "../social/like.ts";
import { TalkSheet } from "../social/talk/sheet.tsx";
import { BigCard, type CardActs, TallCard } from "./card.tsx";
import { feedRows } from "./rows.ts";

const GAP = 12;
type Own = Pick<ChannelCard, "liked" | "likes">;
export default function ChannelPage() {
  const { sp } = useTheme();
  const name = useHeadName("cloud");
  const room = useRoom("wide");
  const per = room >= 1080 ? 3 : room >= 700 ? 2 : 1;
  const { items, first, more, loadingMore, fail, reload } = useMore<ChannelCard>("/channel", { fresh: 300 });
  const [sheet, setSheet] = useState<{ kind: "talk" | "share"; card: ChannelCard } | null>(null);
  /** 剛按過的讚：清單本身不動，只蓋掉那一張。 */
  const [own, setOwn] = useState<Record<string, Own>>({});
  const acts = useMemo<CardActs>(
    () => ({
      onLike: (x, on) => void setLike("file", x.id, on, (now, n) => setOwn((o) => ({ ...o, [x.id]: { liked: now, likes: n ?? Math.max(0, (o[x.id]?.likes ?? x.likes) + (now ? 1 : -1)) } }))),
      onTalk: (card) => setSheet({ kind: "talk", card }),
      onShare: (card) => setSheet({ kind: "share", card }),
    }),
    [],
  );
  const rows = useMemo(() => feedRows(items, per, !more && !loadingMore), [items, per, more, loadingMore]);
  const again = useCallback(async () => {
    await reload();
    setOwn({});
    flashText("換了一批新的");
  }, [reload]);
  const [big, tall] = [(room - GAP * (per - 1)) / per, (room - GAP * (per * 2 - 1)) / (per * 2)];
  return (
    <Screen title={name} up="/home" width="wide" onRefresh={again}>
      {first ? (
        <List
          items={rows}
          keyOf={(r) => r.key}
          rowHeight={per > 1 ? 330 : 300}
          gap={sp(18)}
          more={more}
          empty={<EmptyState icon="cloud-outline" title="還沒有人分享" body="夥伴把雲端檔案設成「公開」，就會出現在這裡。" />}
          render={(r) => (
            <View style={{ flexDirection: "row", gap: GAP }}>
              {r.cards.map((x) => (r.tall ? <TallCard key={x.id} card={x} w={tall} /> : <BigCard key={x.id} card={own[x.id] ? { ...x, ...own[x.id] } : x} w={big} acts={acts} />))}
              {Array.from({ length: (r.tall ? per * 2 : per) - r.cards.length }, (_, i) => (
                <View key={i} style={{ flex: 1 }} />
              ))}
            </View>
          )}
        />
      ) : fail ? (
        <ErrorView fail={fail} onRetry={() => void reload()} />
      ) : (
        <SkeletonRows count={5} picture />
      )}
      {sheet?.kind === "talk" ? <TalkSheet of={{ kind: "file", id: sheet.card.id }} to={{ kind: "file", id: sheet.card.id }} subtitle={sheet.card.name} onClose={() => setSheet(null)} /> : null}
      {sheet?.kind === "share" ? <ShareSheet title={sheet.card.name} url={sheet.card.who.code ? sharePath(sheet.card, sheet.card.who.code) : filePath(sheet.card.id)} onClose={() => setSheet(null)} /> : null}
    </Screen>
  );
}
