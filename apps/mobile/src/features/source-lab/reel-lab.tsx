import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, clipRange, OUTSIDE_NAME, type OutsideVideo, type ReelItem } from "@/api/client";
import { engine } from "@/features/player/engine";
import type { ReelKit } from "@/features/reels/reels-screen";
import { leavePage } from "@/lib/nav-trail";
import { minTouch, space } from "@/theme/tokens";
import { EmptyState } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { NO_PULL } from "@/ui/screen";
import { SAMPLES } from "./samples";

/** 和正式短影音一樣的長度（秒）。 */
const CLIP = 50;
const MINE = "你貼的影片";
type LabReel = { item: ReelItem; label: string; url: string };

/** 站外影片 → 短影音的一頁；片段從影片中段開始，和正式短影音一樣（同時測「直接跳到中間」要等多久）。 */
function reelOf(v: OutsideVideo, label: string, url: string): LabReel {
  const clip = clipRange(0, v.seconds, CLIP, 0.4);
  const src = v.hls ?? v.file ?? null;
  return {
    label,
    url,
    item: {
      id: `lab-${v.source}-${v.id}`, courseId: "lab", title: v.title, courseTitle: "", series: "", seriesTitle: label === MINE ? `${MINE}（${OUTSIDE_NAME[v.source]}）` : label,
      avatarUrl: v.poster, avatarBrand: null, ratio: v.width && v.height ? v.width / v.height : null, posterUrl: v.poster, description: "", date: "",
      media: v.source === "youtube" ? "youtube" : "mux", playable: v.source === "youtube" || !!src, youtubeId: v.source === "youtube" ? v.id : null, muxUrl: src,
      clipStart: clip.start, clipEnd: clip.end, lab: { captions: v.captions?.url ?? null },
      likes: 0, liked: false, likers: [], views: 0, subs: 0, comments: 0, subscribed: false, subKind: "course", href: `/admin/source-lab?u=${encodeURIComponent(url)}`, lockText: "沒有能直接播的影片檔，短影音播不了",
    },
  };
}

/**
 * 影片來源測試 › 用短影音畫面試播（杜杜龍 2026-12-23「來源測試頁，增加短影音的模擬測試畫面，使用相同的來源」）：
 * 每一頁就是首頁短影音的 ReelPage（同一個播放器、預熱、字幕、時間軸），來源換成測試頁的樣本；左上角顯示來源和「滑到後幾秒開始播」。
 * 讚、留言、分享、訂閱不會作用，不寫任何資料。決定全面使用或不使用後，和測試頁一起移除。
 */
export function ReelLab() {
  const [kit, setKit] = useState<ReelKit | null>(null);
  const [bad, setBad] = useState(false);
  useEffect(() => {
    // 短影音的零件從首頁那一支程式檔拿，不可改成直接 import reels-screen（原因見 reels-screen.tsx 最下方）。
    import("../../../app/(tabs)/index").then((m) => setKit(m.reelKit), () => setBad(true));
  }, []);
  if (bad) return <EmptyState icon="cloud-offline-outline" title="短影音畫面讀不到，請重新整理再試" />;
  return kit ? <LabFeed kit={kit} /> : <View style={styles.root} />;
}

function LabFeed({ kit }: { kit: ReelKit }) {
  const { ReelPage, Shade, WaitBug, soundBlocked, warmMux, useOneWheel, WARM, KEEP_BEHIND, WEB_SNAP_ONE } = kit;
  const insets = useSafeAreaInsets();
  const { u } = useLocalSearchParams<{ u?: string }>();
  const [list, setList] = useState<LabReel[] | null>(null);
  const [failed, setFailed] = useState<string[]>([]);
  const [pageH, setPageH] = useState(0);
  const [active, setActive] = useState(0);
  const [firstUp, setFirstUp] = useState(false);
  const [userMuted, setUserMuted] = useState(false);
  const [blocked, setBlocked] = useState(soundBlocked);
  /** 點過畫面系統還是不准有聲（iPhone 的內嵌 YouTube）：之後只有真的點喇叭或畫面才再試。 */
  const strict = useRef(false);
  const [muteFlash, setMuteFlash] = useState(0);
  const [ccOn, setCcOn] = useState(true);
  const [scrubbing, setScrubbing] = useState(false);
  const [focused, setFocused] = useState(true);
  const [visible, setVisible] = useState(true);
  const [took, setTook] = useState<Record<string, number>>({});
  const since = useRef(0);
  const listRef = useRef<FlatList<LabReel>>(null);
  const muted = userMuted || blocked;

  useEffect(() => {
    let off = false;
    warmMux();
    // 自己貼的那支排第一；和樣本同一個網址就不重複。
    const own = typeof u === "string" && u && !SAMPLES.some((x) => x.url === u) ? [{ label: MINE, url: u }] : [];
    const picked = SAMPLES.filter((x) => x.url === u);
    const want = [...own, ...picked, ...SAMPLES.filter((x) => x.url !== u)];
    void Promise.all(want.map((x) => api<OutsideVideo>("GET", `/admin/source-lab?url=${encodeURIComponent(x.url)}`).then((v) => reelOf(v, x.label, x.url), () => x.label))).then((r) => {
      if (off) return;
      since.current = Date.now();
      setFailed(r.filter((x): x is string => typeof x === "string"));
      setList(r.filter((x): x is LabReel => typeof x !== "string"));
    });
    return () => void (off = true);
  }, [u]);
  useFocusEffect(
    useCallback(() => {
      engine.close(); // 短影音畫面不可以和全站播放器同時出聲
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const on = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);
  // 被瀏覽器擋下有聲播放：點任何地方就開聲音（和正式短影音一樣）。
  useEffect(() => {
    if (!blocked || strict.current || Platform.OS !== "web") return;
    const open = () => setBlocked(false);
    const evs = ["pointerup", "touchend", "keydown"] as const;
    for (const e of evs) window.addEventListener(e, open, { capture: true, passive: true });
    return () => evs.forEach((e) => window.removeEventListener(e, open, { capture: true }));
  }, [blocked]);

  const go = (i: number) => {
    if (i === active) return;
    since.current = Date.now();
    setFirstUp(true);
    setActive(i);
  };
  const to = (i: number) => list && i >= 0 && i < list.length && listRef.current?.scrollToIndex({ index: i, animated: true });
  useOneWheel(() => (listRef.current?.getScrollableNode() as HTMLElement | undefined) ?? null, !!pageH && !!list?.length, (d) => !scrubbing && to(active + d));
  const close = () => leavePage("/admin/source-lab");
  const noop = () => flashText("這是測試畫面，這個按鈕不會作用");
  const cur = list?.[active];
  const ms = cur ? took[cur.item.id] : undefined;

  return (
    <View {...NO_PULL} style={styles.root} onLayout={(e) => setPageH(Math.floor(e.nativeEvent.layout.height))}>
      {!list || !pageH ? (
        <View pointerEvents="none" style={styles.wait}><WaitBug /></View>
      ) : !list.length ? (
        <EmptyState icon="cloud-offline-outline" title="影片來源現在都連不上，請稍後再試" />
      ) : (
        <FlatList
          ref={listRef}
          data={list}
          keyExtractor={(x) => x.item.id}
          pagingEnabled
          scrollEnabled={!scrubbing}
          style={{ height: pageH, flexGrow: 0 }}
          snapToInterval={pageH}
          snapToAlignment="start"
          decelerationRate="fast"
          disableIntervalMomentum
          showsVerticalScrollIndicator={false}
          onScroll={(e) => go(Math.min(list.length - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.y / pageH))))}
          scrollEventThrottle={32}
          getItemLayout={(_, i) => ({ length: pageH, offset: pageH * i, index: i })}
          renderItem={({ item: x, index }) => (
            <View style={[{ height: pageH }, WEB_SNAP_ONE]}>
              <ReelPage
                it={x.item}
                height={pageH}
                topPad={insets.top}
                active={index === active}
                wake={0}
                warm={firstUp && ((index > active && index <= active + WARM) || (index < active && index >= active - KEEP_BEHIND))}
                onStart={() => {
                  setFirstUp(true);
                  if (index === active && since.current) {
                    const t = Date.now() - since.current;
                    since.current = 0;
                    setTook((o) => ({ ...o, [x.item.id]: t }));
                  }
                }}
                muted={muted}
                muteFlash={index === active ? muteFlash : 0}
                onToggleMute={() => {
                  if (blocked) (setBlocked(false), setUserMuted(false));
                  else setUserMuted((m) => !m);
                  setMuteFlash((n) => n + 1);
                }}
                ccOn={ccOn}
                onToggleCc={() => setCcOn((v) => !v)}
                onSoundBlocked={() => {
                  if (!soundBlocked()) strict.current = true;
                  setBlocked(true);
                }}
                onScrub={setScrubbing}
                onEnded={() => index === active && !scrubbing && to(index + 1)}
                paused={!focused || !visible}
                onLike={noop}
                onWatched={() => undefined}
                onTalk={noop}
                onShare={noop}
                onCollect={noop}
                onSubscribe={noop}
                onAbout={noop}
                onFull={() => router.push({ pathname: "/admin/source-lab", params: { u: x.url } })}
              />
            </View>
          )}
        />
      )}
      <Shade top height={insets.top + 110} />
      <View pointerEvents="box-none" style={[styles.bar, { top: insets.top + space.sm }]}>
        <View pointerEvents="none" style={{ flex: 1, gap: 2 }}>
          <Text numberOfLines={1} style={styles.name}>{cur ? `${active + 1}／${list!.length}　${cur.label}` : "短影音試播"}</Text>
          <Text numberOfLines={2} style={styles.sub}>
            {!cur ? "正在讀取各個來源…" : !cur.item.playable ? "這一種在短影音播不了" : ms === undefined ? "等待開始播…" : `滑到後 ${(ms / 1000).toFixed(1)} 秒開始播`}
            {failed.length ? `（讀不到：${failed.join("、")}）` : ""}
          </Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="離開短影音試播" onPress={close} style={styles.close}>
          <Ionicons name="close" size={26} color="#fff" />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000", overflow: "hidden" },
  wait: { position: "absolute", inset: 0, alignItems: "center", justifyContent: "center" },
  bar: { position: "absolute", left: space.md, right: space.md, flexDirection: "row", alignItems: "flex-start", gap: space.sm },
  name: { color: "#fff", fontSize: 18, fontWeight: "800" },
  sub: { color: "#fff", fontSize: 14, fontWeight: "600" },
  close: { width: minTouch, height: minTouch, borderRadius: minTouch / 2, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,.5)" },
});
