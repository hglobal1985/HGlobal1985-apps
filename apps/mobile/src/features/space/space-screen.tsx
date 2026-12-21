/**
 * Line雲端頻道（杜杜龍 2026-12-21，規則見 docs/rules/same-space.md）：只放「Line雲端頻道」內容的動態牆。
 * 版面照 YouTube 手機版首頁的主要內容區（上方工具列與底部主選單沿用 App 自己的）：
 * 只有一條動態牆（2026-12-21 拿掉上方分類標籤）；一則一張全寬卡片，每 4 張穿插一組「一列兩格」；往下捲自動載入更多，一路到全站內容都顯示完；下拉重新整理。
 * 順序由伺服器的推薦演算法決定（core/space.ts）；這裡負責記錄停留秒數等行為（space-track.ts）。
 */
import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Platform, RefreshControl, View } from "react-native";
import { api, type SpaceCard, type SpaceFeed } from "@/api/client";
import { CommentBoard } from "@/features/comments/comment-board";
import { itemHref } from "@/features/locker/locker-util";
import { shareLink } from "@/lib/share";
import { useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { EmptyState, LoadingLadybug, LoadingView } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { flashText } from "@/ui/flash-notice";
import { SpaceCardView, SpaceGrid } from "./space-card";
import { useSpaceTracker } from "./space-track";

/** 每幾張大卡插一次「一列兩格」；格子輪流放 2 張、4 張（杜杜龍 2026-12-21：偶爾穿插，像 YouTube Shorts）。 */
const GRID_EVERY = 4;
const GRID_SIZES = [2, 4];
type Row = { key: string; card?: SpaceCard; grid?: SpaceCard[] };

/**
 * 把卡片照伺服器的順序排成畫面上的列：每 4 張大卡後放一組一列兩格（2 或 4 張，依序取下一批卡片）。
 * 還沒到底時，湊不滿的那一組先不畫（等下一頁），已經畫出來的列不會因為載入更多而變動；到底了剩下的照大卡顯示。
 */
export function buildRows(items: SpaceCard[], done: boolean): Row[] {
  const rows: Row[] = [];
  let big = 0;
  let g = 0;
  for (let i = 0; i < items.length; ) {
    if (big >= GRID_EVERY) {
      const n = GRID_SIZES[g % GRID_SIZES.length]!;
      if (items.length - i >= n) {
        const grid = items.slice(i, i + n);
        rows.push({ key: `grid-${grid[0]!.id}`, grid });
        i += n;
        big = 0;
        g++;
        continue;
      }
      if (!done) break;
    }
    const card = items[i]!;
    rows.push({ key: card.id, card });
    big++;
    i++;
  }
  return rows;
}

export function SpaceScreen() {
  const { member } = useSession();
  const loggedIn = !!member;
  const { c } = useTheme();
  const [items, setItems] = useState<SpaceCard[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [muted, setMuted] = useState(true);
  const [talk, setTalk] = useState<SpaceCard | null>(null);
  const seq = useRef(0);
  const busy = useRef(false);
  const tracker = useSpaceTracker(loggedIn);

  const load = useCallback(
    async (reset: boolean, from: string | null) => {
      if (busy.current && !reset) return;
      busy.current = true;
      const id = ++seq.current;
      try {
        const q = `/space/feed${!reset && from ? `?cursor=${encodeURIComponent(from)}` : ""}`;
        const r = await api<SpaceFeed>("GET", q);
        if (id !== seq.current) return;
        setItems((x) => {
          if (reset) return r.items;
          const have = new Set(x.map((y) => y.id));
          return [...x, ...r.items.filter((y) => !have.has(y.id))];
        });
        setCursor(r.cursor);
        setDone(!r.cursor);
        setError(null);
      } catch (e) {
        if (id === seq.current) setError((e as Error).message);
      } finally {
        if (id === seq.current) {
          busy.current = false;
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [],
  );
  useEffect(() => {
    setLoading(true);
    setItems([]);
    setDone(false);
    void load(true, null);
  }, [load, member?.sub]);

  const rows = useMemo(() => buildRows(items, done), [items, done]);
  const patch = (id: string, p: Partial<SpaceCard>) => setItems((x) => x.map((y) => (y.id === id ? { ...y, ...p } : y)));
  const needLogin = () => (flashText("登入後才能使用"), false);

  const open = (card: SpaceCard, hash = "") => {
    tracker.opened(card.id);
    router.push(`${itemHref(card.id)}${hash}` as never);
  };
  const like = async (card: SpaceCard) => {
    if (!loggedIn) return needLogin();
    const on = !card.liked;
    patch(card.id, { liked: on, likes: Math.max(0, card.likes + (on ? 1 : -1)) });
    try {
      const r = await api<{ on: boolean; likes: number }>("POST", "/space/like", { id: card.id, on });
      patch(card.id, { liked: r.on, likes: r.likes });
    } catch (e) {
      patch(card.id, { liked: card.liked, likes: card.likes });
      flashText((e as Error).message);
    }
  };
  const share = async (card: SpaceCard) => {
    await shareLink(card.title, itemHref(card.id)).catch(() => undefined);
  };

  const onViewable = useRef(({ viewableItems }: { viewableItems: { item: unknown }[] }) => {
    const ids: string[] = [];
    let firstVideo: string | null = null;
    for (const v of viewableItems) {
      const row = v.item as Row;
      if (row.card) {
        ids.push(row.card.id);
        if (!firstVideo && (row.card.videoUrl || (row.card.youtubeId && Platform.OS === "web"))) firstVideo = row.card.id;
      } else if (row.grid) ids.push(...row.grid.map((x) => x.id));
    }
    trackerRef.current(ids);
    setActiveId(firstVideo);
  }).current;
  const trackerRef = useRef(tracker.setVisible);
  trackerRef.current = tracker.setVisible;

  if (loading && !items.length) return <LoadingView />;
  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.key}
        renderItem={({ item: r }) =>
          r.grid ? (
            <SpaceGrid cards={r.grid} onOpen={(x) => open(x)} />
          ) : r.card ? (
            <SpaceCardView
              card={r.card}
              playing={activeId === r.card.id}
              muted={muted}
              onToggleMute={() => setMuted((m) => !m)}
              onOpen={() => open(r.card!)}
              onOwner={() => router.push(`/people?sub=${encodeURIComponent(r.card!.ownerSub)}` as never)}
              onLike={() => void like(r.card!)}
              onComments={() => setTalk(r.card!)}
              onShare={() => void share(r.card!)}
            />
          ) : null
        }
        onEndReached={() => !done && cursor && void load(false, cursor)}
        onEndReachedThreshold={1.5}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={{ itemVisiblePercentThreshold: 50 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => (setRefreshing(true), void load(true, null))} tintColor={c.accent} />}
        ListEmptyComponent={error ? <EmptyState icon="cloud-offline-outline" title={error} /> : <EmptyState icon="albums-outline" title="這裡還沒有內容" />}
        ListFooterComponent={!done && items.length ? <View style={{ paddingVertical: space.lg, alignItems: "center" }}><LoadingLadybug /></View> : <View style={{ height: space.xl }} />}
      />
      {/* 留言（杜杜龍 2026-12-21）：上拉面板只看這則的留言，不能留言；要留言點卡片到檔案頁。 */}
      {talk ? (
        <BottomSheet onClose={() => setTalk(null)}>
          <SheetScroll>
            <CommentBoard readOnly courseId={`locker-${talk.id}`} board={{ list: `/locker/items/${encodeURIComponent(talk.id)}/comments`, base: "/locker/comments" }} />
          </SheetScroll>
        </BottomSheet>
      ) : null}
    </View>
  );
}
