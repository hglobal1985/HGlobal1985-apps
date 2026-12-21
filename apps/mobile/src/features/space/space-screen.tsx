/**
 * 同頻空間（杜杜龍 2026-12-21，規則見 docs/rules/same-space.md）：只放「LINE 雲頻道」內容的動態牆。
 * 版面照 YouTube 手機版首頁的主要內容區（上方工具列與底部主選單沿用 App 自己的）：
 * 上方可左右滑的膠囊分類；一則一張全寬卡片；每 6 則插一個 2×2 照片架；往下捲自動載入更多；下拉重新整理。
 * 順序由伺服器的推薦演算法決定（core/space.ts）；這裡負責記錄停留秒數等行為（space-track.ts）。
 */
import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { api, SPACE_TABS, type SpaceCard, type SpaceFeed, type SpaceTab } from "@/api/client";
import { itemHref } from "@/features/locker/locker-util";
import { shareLink } from "@/lib/share";
import { useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, EmptyState, LoadingLadybug, LoadingView } from "@/ui";
import { BottomSheet } from "@/ui/bottom-sheet";
import { flashText } from "@/ui/flash-notice";
import { Icon } from "@/ui/icon";
import { SheetRow } from "@/ui/sheet-row";
import { shareIconName } from "@/ui/share-icon";
import { SpaceCardView, SpaceShelf } from "./space-card";
import { useSpaceTracker } from "./space-track";

/** 每幾張卡片插一次照片架、一個架子放幾張。 */
const SHELF_EVERY = 6;
const SHELF_SIZE = 4;
type Row = { key: string; card?: SpaceCard; shelf?: SpaceCard[] };

/** 把卡片排成畫面上的列：照片先收起來，每 6 張一般卡片後放一個 2×2 照片架；照片分頁或到底了就照一般卡片顯示。 */
export function buildRows(items: SpaceCard[], tab: SpaceTab, done: boolean): Row[] {
  if (tab === "image" || tab === "liked" || tab === "saved") return items.map((card) => ({ key: card.id, card }));
  const rows: Row[] = [];
  let pending: SpaceCard[] = [];
  let since = 0;
  const flushShelf = () => {
    rows.push({ key: `shelf-${pending[0]!.id}`, shelf: pending.slice(0, SHELF_SIZE) });
    pending = pending.slice(SHELF_SIZE);
    since = 0;
  };
  for (const card of items) {
    if (card.kind === "image") {
      pending.push(card);
      if (pending.length >= SHELF_SIZE * 2) flushShelf();
      continue;
    }
    rows.push({ key: card.id, card });
    since++;
    if (since >= SHELF_EVERY && pending.length >= SHELF_SIZE) flushShelf();
  }
  if (done) {
    while (pending.length >= SHELF_SIZE) flushShelf();
    for (const card of pending) rows.push({ key: card.id, card });
  }
  return rows;
}

function TabPills({ value, onChange }: { value: SpaceTab; onChange: (t: SpaceTab) => void }) {
  const { c } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm }}>
      {SPACE_TABS.map((t) => {
        const on = t.key === value;
        return (
          <Pressable key={t.key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(t.key)} style={{ minHeight: 36, paddingHorizontal: space.md, borderRadius: 10, justifyContent: "center", backgroundColor: on ? c.text : c.surfaceMuted }}>
            <AppText variant="callout" style={{ fontWeight: "700", color: on ? c.background : c.text }}>
              {t.label}
            </AppText>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function SpaceScreen() {
  const { member } = useSession();
  const loggedIn = !!member;
  const { c } = useTheme();
  const [tab, setTab] = useState<SpaceTab>("all");
  const [items, setItems] = useState<SpaceCard[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [muted, setMuted] = useState(true);
  const [more, setMore] = useState<SpaceCard | null>(null);
  const seq = useRef(0);
  const busy = useRef(false);
  const tracker = useSpaceTracker(loggedIn);

  const load = useCallback(
    async (reset: boolean, from: string | null) => {
      if (busy.current && !reset) return;
      busy.current = true;
      const id = ++seq.current;
      try {
        const q = `/space/feed?tab=${tab}${!reset && from ? `&cursor=${encodeURIComponent(from)}` : ""}`;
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
    [tab],
  );
  useEffect(() => {
    setLoading(true);
    setItems([]);
    setDone(false);
    void load(true, null);
  }, [load, member?.sub]);

  const rows = useMemo(() => buildRows(items, tab, done), [items, tab, done]);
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
  const save = async (card: SpaceCard) => {
    if (!loggedIn) return needLogin();
    const on = !card.saved;
    patch(card.id, { saved: on });
    try {
      await api("POST", "/space/save", { id: card.id, on });
      flashText(on ? "已收藏" : "已取消收藏");
    } catch (e) {
      patch(card.id, { saved: card.saved });
      flashText((e as Error).message);
    }
  };
  const hide = async (card: SpaceCard) => {
    setMore(null);
    if (!loggedIn) return needLogin();
    setItems((x) => x.filter((y) => y.id !== card.id));
    try {
      await api("POST", "/space/hide", { id: card.id, on: true });
      flashText("好的，之後少推薦這類內容");
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  const share = async (card: SpaceCard) => {
    setMore(null);
    await shareLink(card.title, itemHref(card.id)).catch(() => undefined);
  };

  const onViewable = useRef(({ viewableItems }: { viewableItems: { item: unknown }[] }) => {
    const ids: string[] = [];
    let firstVideo: string | null = null;
    for (const v of viewableItems) {
      const row = v.item as Row;
      if (row.card) {
        ids.push(row.card.id);
        if (!firstVideo && row.card.videoUrl) firstVideo = row.card.id;
      } else if (row.shelf) ids.push(...row.shelf.map((x) => x.id));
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
        ListHeaderComponent={<TabPills value={tab} onChange={(t) => t !== tab && setTab(t)} />}
        stickyHeaderIndices={[0]}
        renderItem={({ item: r }) =>
          r.shelf ? (
            <SpaceShelf cards={r.shelf} onOpen={(x) => open(x)} />
          ) : r.card ? (
            <SpaceCardView
              card={r.card}
              playing={activeId === r.card.id}
              muted={muted}
              onToggleMute={() => setMuted((m) => !m)}
              onOpen={() => open(r.card!)}
              onOwner={() => router.push(`/people?sub=${encodeURIComponent(r.card!.ownerSub)}` as never)}
              onLike={() => void like(r.card!)}
              onComment={() => open(r.card!, "?focus=comments")}
              onSave={() => void save(r.card!)}
              onMore={() => setMore(r.card!)}
            />
          ) : null
        }
        onEndReached={() => !done && cursor && void load(false, cursor)}
        onEndReachedThreshold={1.5}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={{ itemVisiblePercentThreshold: 50 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => (setRefreshing(true), void load(true, null))} tintColor={c.accent} />}
        ListEmptyComponent={error ? <EmptyState icon="cloud-offline-outline" title={error} /> : <EmptyState icon="albums-outline" title={tab === "liked" ? (loggedIn ? "還沒有按讚的內容" : "登入後可以看到你按讚的內容") : tab === "saved" ? (loggedIn ? "還沒有收藏的內容" : "登入後可以看到你收藏的內容") : "這裡還沒有內容"} />}
        ListFooterComponent={!done && items.length ? <View style={{ paddingVertical: space.lg, alignItems: "center" }}><LoadingLadybug /></View> : <View style={{ height: space.xl }} />}
      />
      {more ? (
        <BottomSheet onClose={() => setMore(null)}>
          <SheetRow leading={<Icon name={shareIconName()} size={22} />} title="分享" chevron={false} onPress={() => void share(more)} />
          <SheetRow leading={<Icon name="eye-off-outline" size={22} />} title="不感興趣" subtitle="這則不再出現，類似的內容也會少推薦" chevron={false} onPress={() => void hide(more)} />
        </BottomSheet>
      ) : null}
    </View>
  );
}
