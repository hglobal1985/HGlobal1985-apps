/**
 * 首頁＝短影音（杜杜龍 2026-12-21，照 IG Reels 的操作介面；規則見 docs/rules/reels-home.md）：
 * - 黑底、一次一支、佔滿整個畫面；手勢往上滑＝看下一支（整頁吸附）。可以一直滑下去，永遠滑不完：
 *   同一輪每一堂只出現一次，全部看過就開新的一輪（換一段不同的片段）。
 * - 每支＝某堂課程影片中間隨機截一段（預設 60 秒，後台「首頁短影音設定」可改），播完從頭再播、無限重播，要自己滑才換下一支（超派、至尊都一樣）。
 * - 點畫面中間＝切換靜音（不是暫停，影片繼續播）；第一支一定靜音開始，右上角有靜音圖示；打開過聲音後，後面每支都有聲音。
 * - 右側由上往下：讚、留言（上拉面板＝這門課的留言板，可以留言）、分享（＝上方工具列的「邀請」面板，連結打開同一支、同一段）、加到我的清單。
 * - 左下：課程封面圓圖＋系列名稱＋課程名稱＋訂閱鈕；下面一行說明（點了上拉看完整說明、日期與留言）；「看完整版」到課程頁那一堂。
 * - 不能試看（沒報名、沒權限、獎銜不符）的課程照樣顯示，但只放封面＋「報名看完整版」。
 * - 上方工具列：透明背景、白色圖示與文字。底部主選單照舊。
 * 只有畫面上這一支在播；下一支只先準備好封面與播放網址（不先播放）。
 */
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Platform, Pressable, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import { api, resolveUrl, type Playback, type ReelFeed, type ReelItem } from "@/api/client";
import { CommentBoard } from "@/features/comments/comment-board";
import { InvitePanel, QrGlyph } from "@/features/invite-button";
import { AddToListSheet } from "@/features/my-lists/add-to-list";
import { useMark } from "@/features/my-lists/store";
import { onHomeReset } from "@/lib/home-reset";
import { useSession } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, EmptyState, LoadingView, ShareIcon, ThumbFallback, TopBarButton } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { FLASH_ICON, flashText, showFlash } from "@/ui/flash-notice";
import { ListIcon } from "@/ui/list-icon";
import { SafeImage as Image } from "@/ui/safe-image";
import { ReelEdmPage, ReelPicksPage } from "./reel-grids";
import { useReelTracker } from "./reel-track";
import { ReelVideo } from "./reel-video";

const WHITE = "#FFFFFF";
const DIM = "rgba(255,255,255,0.8)";
type Row = { key: string; item?: ReelItem; grid?: "picks" | "edm" };

/** 這次開著 App 期間有沒有打開過聲音（打開過＝後面每一支都有聲音）。 */
let soundOn = false;
/** Mux 播放網址暫存（只準備畫面上這支與下一支）。 */
const srcCache = new Map<string, Promise<string | null>>();
function muxSrc(it: ReelItem): Promise<string | null> {
  const k = `${it.courseId}/${it.id}`;
  let p = srcCache.get(k);
  if (!p) {
    p = api<Playback>("GET", `/courses/${it.courseId}/lessons/${it.id}/playback`)
      .then((r) => (r.kind === "hls" || r.kind === "video" ? resolveUrl(r.url) : null))
      .catch(() => (srcCache.delete(k), null));
    srcCache.set(k, p);
  }
  return p;
}

/** 依後台設定穿插四格：gridEvery 支短影音後放一組；mode 1＝輪流、2＝隨機、3＝只放為你推薦、4＝只放課表與 EDM。 */
function buildRows(items: { item: ReelItem; key: string }[], every: number, mode: number): Row[] {
  const rows: Row[] = [];
  let g = 0;
  items.forEach((x, i) => {
    rows.push({ key: x.key, item: x.item });
    if (every > 0 && (i + 1) % every === 0) {
      const kind: "picks" | "edm" = mode === 3 ? "picks" : mode === 4 ? "edm" : mode === 2 ? (hash(x.key) % 2 ? "picks" : "edm") : g % 2 === 0 ? "picks" : "edm";
      rows.push({ key: `grid-${x.key}`, grid: kind });
      g++;
    }
  });
  return rows;
}
function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function ReelsScreen() {
  const { member } = useSession();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ reel?: string; at?: string }>();
  const [pageH, setPageH] = useState(0);
  const [list, setList] = useState<{ item: ReelItem; key: string }[]>([]);
  const [grid, setGrid] = useState({ every: 8, mode: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [muted, setMuted] = useState(!soundOn);
  const [talk, setTalk] = useState<ReelItem | null>(null);
  const [about, setAbout] = useState<ReelItem | null>(null);
  const [share, setShare] = useState<ReelItem | null>(null);
  const [collect, setCollect] = useState<ReelItem | null>(null);
  const [muteFlash, setMuteFlash] = useState(0);
  const cursor = useRef<string | null>(null);
  const round = useRef(0);
  const seenRound = useRef(new Set<string>());
  const busy = useRef(false);
  const gen = useRef(0);
  const tracker = useReelTracker(!!member);
  const listRef = useRef<FlatList<Row>>(null);

  /** 讀下一批；這一輪讀完（cursor 沒了）就開新的一輪。 */
  const loadMore = useCallback(async (reset = false) => {
    if (busy.current && !reset) return;
    // 重新開始（登入狀態改變、再按一次首頁）時，還在路上的舊請求結果一律丟掉。
    const my = reset ? ++gen.current : gen.current;
    busy.current = true;
    try {
      let first: ReelItem | null = null;
      if (reset) {
        cursor.current = null;
        round.current = 0;
        seenRound.current = new Set();
        const id = typeof params.reel === "string" ? params.reel : "";
        if (id) first = await api<ReelItem>("GET", `/reels/item?id=${encodeURIComponent(id)}${params.at ? `&t=${encodeURIComponent(String(params.at))}` : ""}`).catch(() => null);
      }
      const r = await api<ReelFeed>("GET", `/reels/feed${cursor.current ? `?cursor=${encodeURIComponent(cursor.current)}` : ""}`);
      if (my !== gen.current) return;
      setGrid({ every: r.gridEvery, mode: r.gridMode });
      const fresh: { item: ReelItem; key: string }[] = [];
      if (first) (seenRound.current.add(first.id), fresh.push({ item: first, key: `0-${first.id}` }));
      for (const it of r.items) {
        if (seenRound.current.has(it.id)) continue;
        seenRound.current.add(it.id);
        fresh.push({ item: it, key: `${round.current}-${it.id}` });
      }
      if (r.cursor) cursor.current = r.cursor;
      else {
        // 這一輪全部出現過：下一批開新的一輪（同一堂會再出現，但換一段不同的片段）。
        cursor.current = null;
        round.current++;
        seenRound.current = new Set();
      }
      setList((x) => (reset ? fresh : [...x, ...fresh]));
      setError(null);
    } catch (e) {
      if (my === gen.current) setError((e as Error).message);
    } finally {
      if (my === gen.current) {
        busy.current = false;
        setLoading(false);
      }
    }
  }, [params.reel, params.at]);

  useEffect(() => {
    setLoading(true);
    setActive(0);
    void loadMore(true);
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [member?.sub, params.reel]); // eslint-disable-line react-hooks/exhaustive-deps

  // 已經在首頁再按一次底部「首頁」＝回到第一支、重新推薦（和其他分頁一樣，lib/home-reset）。
  useEffect(
    () =>
      onHomeReset(() => {
        setActive(0);
        listRef.current?.scrollToOffset({ offset: 0, animated: false });
        void loadMore(true);
      }),
    [loadMore],
  );
  const rows = useMemo(() => buildRows(list, grid.every, grid.mode), [list, grid]);
  const cur = rows[active];
  useEffect(() => {
    tracker.setActive(cur?.item?.id ?? null);
    // 只先準備下一支（Mux 播放網址）；YouTube 不用先準備。
    const next = rows[active + 1]?.item;
    if (next?.playable && next.media === "mux") void muxSrc(next);
    if (rows.length - active < 4) void loadMore();
  }, [active, rows.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!pageH) return;
    const i = Math.max(0, Math.round(e.nativeEvent.contentOffset.y / pageH));
    if (i !== active) setActive(i);
  };
  const patch = (id: string, p: Partial<ReelItem>) => setList((x) => x.map((y) => (y.item.id === id ? { ...y, item: { ...y.item, ...p } } : y)));
  const toggleMute = () => {
    setMuted((m) => {
      soundOn = m;
      return !m;
    });
    setMuteFlash((n) => n + 1);
  };
  const like = async (it: ReelItem) => {
    if (!member) return flashText("登入後才能按讚");
    const on = !it.liked;
    patch(it.id, { liked: on, likes: Math.max(0, it.likes + (on ? 1 : -1)) });
    try {
      const r = await api<{ on: boolean; likes: number }>("POST", "/reels/like", { id: it.id, on });
      patch(it.id, { liked: r.on, likes: r.likes });
    } catch (e) {
      patch(it.id, { liked: it.liked, likes: it.likes });
      flashText((e as Error).message);
    }
  };
  const subscribe = async (it: ReelItem) => {
    if (!member) return void router.push({ pathname: "/me", params: { next: "/" } });
    const kind = it.subKind;
    try {
      const r = await api<{ subscribed: boolean }>("POST", `/${kind}-subscription`, { [kind]: kind === "series" ? it.series : it.courseId });
      setList((x) => x.map((y) => ((kind === "series" ? y.item.series === it.series : y.item.courseId === it.courseId) && y.item.subKind === kind ? { ...y, item: { ...y.item, subscribed: r.subscribed } } : y)));
      showFlash({ icon: <Ionicons name={r.subscribed ? "notifications" : "notifications-off-outline"} size={FLASH_ICON - 3} color={r.subscribed ? "#E0A800" : "#8A8A8A"} />, title: r.subscribed ? "已訂閱" : "已取消訂閱", body: r.subscribed ? (kind === "series" ? "這個系列有新課程上架會通知你" : "這門課有新章節或新教材會通知你") : "不會再收到通知" });
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  const openFull = (it: ReelItem) => {
    tracker.opened(it.id);
    router.push(it.href as never);
  };

  // 參數不可以用 t：首頁的 ?t= 是「加入主畫面」登入通行證（install-manifest.tsx 會把它拿掉、central.ts 會拿去兌換）。
  const sharePath = (it: ReelItem) => `/?reel=${encodeURIComponent(it.id)}&at=${it.clipStart}`;
  const topH = insets.top + 52;

  return (
    <View style={styles.root} onLayout={(e) => setPageH(Math.floor(e.nativeEvent.layout.height))}>
      {loading && !list.length ? (
        <LoadingView />
      ) : !rows.length ? (
        <EmptyState icon={error ? "cloud-offline-outline" : "film-outline"} title={error ?? "這裡還沒有影片"} />
      ) : pageH ? (
        <FlatList
          ref={listRef}
          data={rows}
          keyExtractor={(r) => r.key}
          pagingEnabled
          snapToInterval={pageH}
          snapToAlignment="start"
          decelerationRate="fast"
          disableIntervalMomentum
          showsVerticalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={32}
          getItemLayout={(_, i) => ({ length: pageH, offset: pageH * i, index: i })}
          windowSize={3}
          initialNumToRender={2}
          maxToRenderPerBatch={2}
          removeClippedSubviews={Platform.OS !== "web"}
          renderItem={({ item: r, index }) =>
            r.grid === "picks" ? (
              <ReelPicksPage height={pageH} />
            ) : r.grid === "edm" ? (
              <ReelEdmPage height={pageH} />
            ) : r.item ? (
              <ReelPage
                it={r.item}
                height={pageH}
                topPad={topH}
                active={index === active}
                muted={muted}
                muteFlash={index === active ? muteFlash : 0}
                onToggleMute={toggleMute}
                onLike={() => void like(r.item!)}
                onTalk={() => setTalk(r.item!)}
                onShare={() => setShare(r.item!)}
                onCollect={() => (member ? setCollect(r.item!) : flashText("登入後才能加到我的清單"))}
                onSubscribe={() => void subscribe(r.item!)}
                onAbout={() => setAbout(r.item!)}
                onFull={() => openFull(r.item!)}
              />
            ) : null
          }
        />
      ) : null}
      {/* 上方工具列（杜杜龍 2026-12-21）：透明背景、只留白色的圖示與文字。 */}
      <View pointerEvents="box-none" style={[styles.top, { paddingTop: insets.top, height: topH }]}>
        <Text style={styles.topTitle} accessibilityRole="header">短影音</Text>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          {cur?.item && Platform.OS === "web" ? (
            <Pressable accessibilityRole="button" accessibilityLabel={muted ? "打開聲音" : "靜音"} onPress={toggleMute} hitSlop={8} style={styles.topIcon}>
              <Ionicons name={muted ? "volume-mute" : "volume-high"} size={22} color={WHITE} />
            </Pressable>
          ) : null}
          <TopBarButton label="邀請" tone="white" accessibilityLabel="邀請：顯示這一支的 QR Code 與網址" icon={<QrGlyph size={22} color={WHITE} />} onPress={() => (cur?.item ? setShare(cur.item) : undefined)} />
        </View>
      </View>
      {talk ? (
        <BottomSheet onClose={() => setTalk(null)}>
          <SheetScroll>
            <AppText variant="headline" numberOfLines={2}>{talk.courseTitle}</AppText>
            <CommentBoard courseId={talk.courseId} playing={{ id: talk.id, title: talk.title }} />
          </SheetScroll>
        </BottomSheet>
      ) : null}
      {about ? (
        <BottomSheet onClose={() => setAbout(null)}>
          <SheetScroll>
            <AppText variant="headline">{about.title}</AppText>
            <AppText tone="muted" variant="caption">{[about.seriesTitle, about.courseTitle].filter(Boolean).join(" ・ ")}{about.date ? `　${about.date}` : ""}</AppText>
            {about.description ? <AppText selectable style={{ marginTop: space.sm }}>{about.description}</AppText> : null}
            <View style={{ height: space.md }} />
            <CommentBoard courseId={about.courseId} playing={{ id: about.id, title: about.title }} />
          </SheetScroll>
        </BottomSheet>
      ) : null}
      {share ? <InvitePanel title={share.title} path={sharePath(share)} parts={[share.seriesTitle, share.courseTitle, share.title]} onClose={() => setShare(null)} /> : null}
      {collect ? <AddToListSheet target={{ kind: "lesson", ref: collect.id, ref2: collect.courseId }} title={collect.title} onClose={() => setCollect(null)} /> : null}
    </View>
  );
}

/** 讚（和播放頁、Line雲端頻道同一款大拇指，白色）。 */
function ThumbIcon({ on }: { on: boolean }) {
  return (
    <Svg width={30} height={30} viewBox="0 0 24 24" fill={on ? WHITE : "none"} stroke={WHITE} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M7 10v12M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
    </Svg>
  );
}

function SideBtn({ label, count, onPress, children }: { label: string; count?: string; onPress: () => void; children: React.ReactNode }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6} style={({ pressed }) => [styles.side, { opacity: pressed ? 0.6 : 1 }]}>
      {children}
      {count ? <Text style={styles.sideCount}>{count}</Text> : null}
    </Pressable>
  );
}

const countText = (n: number) => (n >= 10000 ? `${Math.round(n / 1000) / 10}萬` : String(n));

/** 底部暗化，讓白字在亮的畫面上也看得清楚。 */
function Shade({ top }: { top?: boolean }) {
  const id = top ? "reelShadeTop" : "reelShade";
  return (
    <Svg pointerEvents="none" width="100%" height={top ? 120 : "45%"} style={top ? { position: "absolute", left: 0, right: 0, top: 0 } : { position: "absolute", left: 0, right: 0, bottom: 0 }} preserveAspectRatio="none" viewBox="0 0 1 1">
      <Defs>
        <LinearGradient id={id} x1="0" y1={top ? "1" : "0"} x2="0" y2={top ? "0" : "1"}>
          <Stop offset="0" stopColor="#000" stopOpacity="0" />
          <Stop offset="1" stopColor="#000" stopOpacity={top ? "0.55" : "0.75"} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="1" height="1" fill={`url(#${id})`} />
    </Svg>
  );
}

function ReelPage(p: {
  it: ReelItem;
  height: number;
  topPad: number;
  active: boolean;
  muted: boolean;
  muteFlash: number;
  onToggleMute: () => void;
  onLike: () => void;
  onTalk: () => void;
  onShare: () => void;
  onCollect: () => void;
  onSubscribe: () => void;
  onAbout: () => void;
  onFull: () => void;
}) {
  const { it } = p;
  const [src, setSrc] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [prog, setProg] = useState(0);
  const [flash, setFlash] = useState(false);
  const inList = useMark({ kind: "lesson", ref: it.id }) > 0;
  const canPlay = it.playable && Platform.OS === "web";
  useEffect(() => {
    if (!p.active) return setPlaying(false);
    if (canPlay && it.media === "mux") {
      let off = false;
      void muxSrc(it).then((u) => !off && setSrc(u));
      return () => void (off = true);
    }
  }, [p.active, it.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!p.muteFlash) return;
    setFlash(true);
    const t = setTimeout(() => setFlash(false), 700);
    return () => clearTimeout(t);
  }, [p.muteFlash]);
  const poster = it.posterUrl ? resolveUrl(it.posterUrl) : null;
  const avatar = it.avatarUrl ? resolveUrl(it.avatarUrl) : null;
  return (
    <View style={{ height: p.height, backgroundColor: "#000", overflow: "hidden" }}>
      {/* 封面：影片開始播之前、或不能試看時顯示（原始比例置中）。 */}
      {poster ? <Image source={{ uri: poster }} resizeMode="contain" style={[StyleSheet.absoluteFill, { opacity: playing ? 0 : 1 }]} /> : <View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}><ThumbFallback size={96} /></View>}
      {p.active && canPlay ? (
        <ReelVideo kind={it.media} videoId={it.youtubeId} src={src} start={it.clipStart} end={it.clipEnd} muted={p.muted} onProgress={setProg} onPlaying={() => setPlaying(true)} />
      ) : null}
      <Shade top />
      <Shade />
      {/* 點畫面中間＝切換靜音（不是暫停）。 */}
      <Pressable accessibilityRole="button" accessibilityLabel={p.muted ? "打開聲音" : "靜音"} onPress={canPlay ? p.onToggleMute : p.onFull} style={[StyleSheet.absoluteFill, { top: p.topPad }]} />
      {flash && canPlay ? (
        <View pointerEvents="none" style={styles.flashWrap}>
          <View style={styles.flash}>
            <Ionicons name={p.muted ? "volume-mute" : "volume-high"} size={34} color={WHITE} />
          </View>
        </View>
      ) : null}
      {!it.playable ? (
        <View pointerEvents="box-none" style={styles.lockWrap}>
          <View style={styles.lockBox}>
            <Ionicons name="lock-closed" size={28} color={WHITE} />
            <Text style={styles.lockText}>{it.lockText ?? "報名後就能看完整版"}</Text>
            <Pressable accessibilityRole="button" onPress={p.onFull} style={styles.lockBtn}>
              <Text style={styles.lockBtnText}>報名看完整版</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      {/* 右側按鈕（由上往下）：讚、留言、分享、加到我的清單。 */}
      <View style={styles.sideCol}>
        <SideBtn label={it.liked ? `已按讚（${it.likes}），按一下收回` : `按讚（${it.likes}）`} count={it.likes ? countText(it.likes) : undefined} onPress={p.onLike}>
          <ThumbIcon on={it.liked} />
        </SideBtn>
        <SideBtn label={`留言（${it.comments}）`} count={it.comments ? countText(it.comments) : undefined} onPress={p.onTalk}>
          <Ionicons name="chatbubble-outline" size={30} color={WHITE} style={{ transform: [{ scaleX: -1 }] }} />
        </SideBtn>
        <SideBtn label="分享" onPress={p.onShare}>
          <ShareIcon size={30} color={WHITE} uiOnly />
        </SideBtn>
        <SideBtn label={inList ? "已加到我的清單" : "加到我的清單"} onPress={p.onCollect}>
          <ListIcon size={30} color={WHITE} added={inList} />
        </SideBtn>
      </View>
      {/* 左下：課程封面圓圖＋系列名稱＋課程名稱＋訂閱；說明一行；看完整版。 */}
      <View style={styles.info}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
          <View style={styles.avatar}>{avatar ? <Image source={{ uri: avatar }} resizeMode="cover" style={StyleSheet.absoluteFill} /> : <ThumbFallback size={20} />}</View>
          <View style={{ flexShrink: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={styles.name}>{it.seriesTitle || it.courseTitle}</Text>
            {it.seriesTitle && it.seriesTitle !== it.courseTitle ? <Text numberOfLines={1} style={styles.course}>{it.courseTitle}</Text> : null}
          </View>
          <Pressable accessibilityRole="button" accessibilityState={{ selected: it.subscribed }} accessibilityLabel={it.subscribed ? "已訂閱，再按一下取消" : `訂閱這個${it.subKind === "series" ? "系列" : "課程"}`} onPress={p.onSubscribe} hitSlop={6} style={[styles.subBtn, it.subscribed ? styles.subOn : null]}>
            <Text style={styles.subText}>{it.subscribed ? "已訂閱" : "訂閱"}</Text>
          </Pressable>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={`看說明：${it.title}`} onPress={p.onAbout} hitSlop={4}>
          <Text numberOfLines={1} style={styles.caption}>
            {it.title}
            {it.description ? <Text style={{ color: DIM }}>{`　${it.description.replace(/\s+/g, " ")}`}</Text> : null}
          </Text>
        </Pressable>
        {it.playable ? (
          <Pressable accessibilityRole="button" accessibilityLabel="看完整版" onPress={p.onFull} style={styles.fullBtn}>
            <Ionicons name="play" size={14} color={WHITE} />
            <Text style={styles.fullText}>看完整版</Text>
            <Ionicons name="chevron-forward" size={14} color={WHITE} />
          </Pressable>
        ) : null}
      </View>
      {p.active && canPlay ? (
        <View pointerEvents="none" style={styles.progTrack}>
          <View style={[styles.progBar, { width: `${Math.round(prog * 1000) / 10}%` }]} />
        </View>
      ) : null}
    </View>
  );
}

const shadow = { textShadowColor: "rgba(0,0,0,0.5)", textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } };
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000" },
  top: { position: "absolute", left: 0, right: 0, top: 0, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: space.md, paddingRight: 4, zIndex: 5 },
  topTitle: { color: WHITE, fontSize: 22, fontWeight: "800", ...shadow },
  topIcon: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  sideCol: { position: "absolute", right: 6, bottom: 24, alignItems: "center", gap: 14 },
  side: { minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center", gap: 2 },
  sideCount: { color: WHITE, fontSize: 13, lineHeight: 16, fontWeight: "700", ...shadow },
  info: { position: "absolute", left: space.md, right: 72, bottom: 20, gap: 8 },
  avatar: { width: 34, height: 34, borderRadius: 17, overflow: "hidden", borderWidth: 1, borderColor: "rgba(255,255,255,0.6)", backgroundColor: "#222", alignItems: "center", justifyContent: "center" },
  name: { color: WHITE, fontSize: 15, lineHeight: 19, fontWeight: "700", ...shadow },
  course: { color: DIM, fontSize: 12, lineHeight: 16, ...shadow },
  subBtn: { height: 30, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: "rgba(255,255,255,0.75)", alignItems: "center", justifyContent: "center" },
  subOn: { backgroundColor: "rgba(255,255,255,0.18)", borderColor: "rgba(255,255,255,0.35)" },
  subText: { color: WHITE, fontSize: 14, lineHeight: 18, fontWeight: "700" },
  caption: { color: WHITE, fontSize: 14, lineHeight: 19, ...shadow },
  fullBtn: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 4, height: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: "rgba(255,255,255,0.2)" },
  fullText: { color: WHITE, fontSize: 14, lineHeight: 18, fontWeight: "700" },
  lockWrap: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, alignItems: "center", justifyContent: "center", paddingHorizontal: space.xl },
  lockBox: { alignItems: "center", gap: space.sm, backgroundColor: "rgba(0,0,0,0.55)", borderRadius: 16, padding: space.lg },
  lockText: { color: WHITE, fontSize: 15, lineHeight: 21, textAlign: "center" },
  lockBtn: { height: 44, paddingHorizontal: 20, borderRadius: 22, backgroundColor: "#0C603C", alignItems: "center", justifyContent: "center" },
  lockBtnText: { color: WHITE, fontSize: 16, lineHeight: 20, fontWeight: "800" },
  flashWrap: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, alignItems: "center", justifyContent: "center" },
  flash: { width: 72, height: 72, borderRadius: 36, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center" },
  progTrack: { position: "absolute", left: 0, right: 0, bottom: 0, height: 2, backgroundColor: "rgba(255,255,255,0.25)" },
  progBar: { height: 2, backgroundColor: WHITE },
});
