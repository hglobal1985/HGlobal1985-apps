/** 找課的「LINE頻道」（/channel）：大家公開的照片、影片、文件，照你的喜好排，往下滑不停。
 * 和其他區的「全部」同一種版面：搜尋、標籤、縮圖或列表；多一種「動態」（一張一張大的，影片會自己播）。 */
import { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import { useMore, withQuery } from "@kit/data";
import { useStay } from "@kit/layers";
import { useRoom, useTheme } from "@kit/theme";
import { Chips, EmptyState, ErrorView, Field, flashText, List, Screen, SkeletonRows } from "@kit/ui";
import { CHANNEL_KINDS, type ChannelCard, type ChannelKind } from "@shared/locker.ts";
import { LookBar } from "../find/gallery.tsx";
import { useHeadName } from "../find/head-name.ts";
import { type Look, rowColumns, useLook, useZoom } from "../find/look-pick.ts";
import { useSettled } from "../find/settled.ts";
import { filePath, sharePath } from "../locker/core.ts";
import { ShareButton, ShareSheet } from "../share/share-button.tsx";
import { setLike } from "../social/like.ts";
import { TalkSheet } from "../social/talk/sheet.tsx";
import { BigCard, type CardActs, SmallCard, SmallLine, TallCard } from "./card.tsx";
import { feedRows } from "./rows.ts";

const GAP = 12;
type Own = Pick<ChannelCard, "liked" | "likes">;
export default function ChannelPage() {
  const { sp } = useTheme();
  const name = useHeadName("cloud");
  const room = useRoom("wide");
  const per = room >= 1080 ? 3 : room >= 700 ? 2 : 1;
  const [text, setText] = useStay("q", "");
  const q = useSettled(text.trim(), 350);
  const [kind, setKind] = useStay<ChannelKind | "all">("kind", "all");
  const [look, setLook] = useLook<Look | "feed">("cloud", "grid");
  const zoom = useZoom("cloud", room, sp(178));
  const { items, first, more, loadingMore, fail, reload } = useMore<ChannelCard>(withQuery("/channel", { kind: kind === "all" ? undefined : kind, q: q || undefined }), { fresh: 300 });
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
  const cols = look === "rows" ? rowColumns(room) : zoom.per;
  const none = <EmptyState icon="cloud-outline" title={q ? `找不到「${q}」` : "還沒有人分享"} body={q ? "換一個字，或只打其中一兩個字試試看。" : "夥伴把雲端檔案設成「公開」，就會出現在這裡。"} />;
  const [big, tall] = [(room - GAP * (per - 1)) / per, (room - GAP * (per * 2 - 1)) / (per * 2)];
  return (
    <Screen title={name} up="/find" width="wide" onRefresh={again} right={<ShareButton title={name} url="/channel" />}>
      <Field kind="search" value={text} onChange={setText} placeholder="找檔案名稱" clearable max={60} />
      <Chips scroll value={kind} onChange={setKind} options={[{ key: "all" as const, label: "全部" }, ...(Object.keys(CHANNEL_KINDS) as ChannelKind[]).map((key) => ({ key, label: CHANNEL_KINDS[key] }))]} />
      <LookBar look={look} setLook={setLook} zoom={zoom} more={{ key: "feed", label: "動態", icon: "albums-outline" }} />
      {first && look !== "feed" ? (
        <List key={`${look}${cols}`} items={items} keyOf={(x) => x.id} columns={cols} gap={GAP} rowHeight={look === "rows" ? sp(78) : Math.round((room / cols) * 0.75) + sp(62)} more={more} empty={none} render={(x) => (look === "rows" ? <SmallLine card={x} /> : <SmallCard card={x} w={Math.round((room - GAP * (cols - 1)) / cols)} />)} />
      ) : first ? (
        <List
          items={rows}
          keyOf={(r) => r.key}
          rowHeight={per > 1 ? 330 : 300}
          gap={sp(18)}
          more={more}
          empty={none}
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
