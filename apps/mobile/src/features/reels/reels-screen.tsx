/**
 * 首頁＝短影音（杜杜龍 2026-12-21，照 IG Reels 的操作介面；規則見 docs/rules/reels-home.md）：
 * - 黑底、一次一支、佔滿整個畫面；手勢往上滑＝看下一支（整頁吸附）。可以一直滑下去，永遠滑不完：
 *   同一輪每一堂只出現一次，全部看過就開新的一輪。同一支影片當天固定同一段，隔天再換（杜杜龍 2026-12-23）。
 * - 每支＝某堂課程影片中間隨機截一段（預設 50 秒（杜杜龍 2026-12-22 從 60 改 50），後台「首頁短影音設定」可改），播完從頭再播、無限重播，要自己滑才換下一支（超派、至尊都一樣）。
 * - 點畫面中間＝切換靜音（不是暫停，影片繼續播）。每次進來預設有聲音；瀏覽器不准時先靜音播＋「點一下開聲音」（見 soundBlocked）。
 * - 右側由上往下：靜音、讚、留言（上拉面板＝這門課的留言板，可以留言）、分享（＝邀請面板，連結打開同一支、同一段）、加到我的清單。
 * - 左下：課程封面圓圖＋系列名稱＋課程名稱＋訂閱鈕；下面一行說明（點了上拉看完整說明、日期與留言）；「看完整版」到課程頁那一堂。
 * - 四大專區一律可以試看那一段（杜杜龍 2026-12-22：無視權限、報名、獎銜，訪客也一樣）；看完整版進課程頁仍照原本權限。
 * - 沒有上方工具列（杜杜龍 2026-12-22 拿掉，連「短影音」三個字）。
 * - 底部時間軸加粗，最右側顯示這一段還剩幾秒。有字幕時間軸的影片強制顯示字幕（只顯示這一段，跟著播放時間走）。
 * 秒開：畫面上這支在播，下一、下兩支先預熱（建好播放器、緩衝到起點、不出聲）；還沒開始播之前顯示封面＋瓢蟲動畫，不會黑畫面。
 */
import { useReelBgAudio } from "./reel-bg-pref";
import { NO_PULL } from "@/ui/screen";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect, useLocalSearchParams, useNavigation } from "expo-router";
import { openTab } from "@/lib/open-tab";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, FlatList, Image as RNImage, PanResponder, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient, Mask, Rect, Stop } from "react-native-svg";
import { api, clipAt, resolveUrl, type ReelFeed, type ReelItem, type ReelLiker } from "@/api/client";
import { CommentBoard } from "@/features/comments/comment-board";
import { ThumbIcon, countText } from "@/features/likes/like-pill";
import { guestLiked, sendLike, useLikeWatch } from "@/features/likes/like-store";
import { engine } from "@/features/player/engine";
import { usePlayer } from "@/features/player/use-player";
import { InvitePanel } from "@/features/invite-button";
import { CaptionText } from "@/features/player/caption-text";
import { CcIcon } from "@/features/player/controls-bar";
import { AddToListSheet } from "@/features/my-lists/add-to-list";
import { useMark } from "@/features/my-lists/store";
import { useModeProfile } from "@/lib/app-mode";
import { onHomeReset, useReportAway } from "@/lib/home-reset";
import { useSession } from "@/state/session";
import { dropBootWait, markFirstFeed } from "@/lib/first-feed";
import { BOOT_SUB } from "@/lib/boot-sub";
import { useThumb } from "@/lib/thumb";
import { space } from "@/theme/tokens";
import { AppText, CenterRound, EmptyState, ErrorView, LoadingLadybug, ShareIcon, ThumbFallback } from "@/ui";
import { BottomSheet, SheetScroll, useVisibleArea } from "@/ui/bottom-sheet";
import { BrandTitle } from "@/ui/brand-title";
import { useBackToClose } from "@/lib/back-close";
import { hideNavBar } from "@/ui/bottom-bar";
import { FLASH_ICON, flashText, showFlash } from "@/ui/flash-notice";
import { ListIcon } from "@/ui/list-icon";
import { BrandCover } from "@/ui/brand-cover";
import { SafeImage as Image } from "@/ui/safe-image";
import { BOOT_HOME, fetchedAt, readSnap, SNAP_N, takeEarlyFeed, writeSnap } from "./reel-early";
import { ReelEdmPage, ReelPicksPage } from "./reel-grids";
import { ReelPromoPage } from "./reel-promo";
import { keepReels, keepSec, keptReels } from "./reel-memory";
import { useReelOwner } from "./reel-owner";
import { useOneWheel } from "./reel-wheel";
import { useReelTracker } from "./reel-track";
import { ReelVideo, warmMux } from "./reel-video";
import type { ReelAsk } from "./reel-video-props";

/** 左下課程頭像的直徑；左上角寰宇 logo 也用同一個大小（杜杜龍 2026-12-22）。 */
const AVATAR_SIZE = 34;
/** 頭像和系列名稱的間距；左上角 logo 和「寰宇行動大學」用同一個，字的左邊和系列名稱切齊（杜杜龍 2026-12-22）。 */
const INFO_GAP = space.sm;
const WHITE = "#FFFFFF";
const DIM = "rgba(255,255,255,0.8)";
type Row = { key: string; item?: ReelItem; grid?: "picks" | "edm" | "promo" };

/**
 * 聲音（杜杜龍 2026-12-22，取代「預設靜音」）：每次進入短影音預設有聲音。
 * 瀏覽器規定：剛打開網頁、使用者還沒點過任何東西時不准有聲自動播放（iPhone Safari、安卓 Chrome 都一樣）——
 * 這時先靜音播（不黑畫面），畫面中央顯示「點一下開聲音」，使用者點任何地方或做任何手勢就立刻開聲音。
 * 從 App 內按底部「短影音」進來（已經點過）直接有聲。自己按靜音的，這次瀏覽期間維持靜音；下次進來又回到有聲。
 */
function soundBlocked(): boolean {
  if (Platform.OS !== "web" || typeof navigator === "undefined") return false;
  const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  return ua ? !ua.hasBeenActive : true; // 舊瀏覽器判斷不了：當作會被擋，先靜音＋提示
}
/** 畫面上這一支現在播到影片的第幾秒（影片原始秒數）：留言時記下時間點用（杜杜龍 2026-12-23）；放在模組變數，不必每一拍重畫。 */
const reelAt = { id: "", sec: 0 };
const reelSec = (id: string) => () => (reelAt.id === id ? reelAt.sec : null);

/** 預熱幾支（畫面上這支之後）。 */
const IOS_WEB = Platform.OS === "web" && typeof navigator !== "undefined" && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));
/** iPhone／iPad 能同時開的影片很少，開太多會播不出來（杜杜龍 2026-12-22）：前後各只留 1 支，其他裝置各 2 支。 */
const WARM = IOS_WEB ? 1 : 2;
/** 往回滑也要立刻播（杜杜龍 2026-12-22 回報：回到上一支直式影片要等很久）：前面 2 支的播放器也保留不銷毀（暫停、停在原位）。 */
const KEEP_BEHIND = IOS_WEB ? 1 : 2;
/** 整個網頁在背景超過這麼久，回來時播放器一律重建（見 ReelsScreen 的 cold）。 */
const COLD_MS = 180_000;
const ratioSeen = new Map<string, number>();
type Cues = { size: number; cues: { s: number; e: number; t: string }[] };
/** 字幕暫存（同一支、同一段只問一次）。 */
const ccCache = new Map<string, Promise<Cues>>();
function cuesOf(it: ReelItem): Promise<Cues> {
  const k = `${it.id}/${it.clipStart}`;
  let p = ccCache.get(k);
  if (!p) {
    if (it.lab && !it.lab.captions) return Promise.resolve({ size: 2, cues: [] });
    p = api<Cues>("GET", it.lab?.captions ?? `/reels/captions?id=${encodeURIComponent(it.id)}&at=${clipAt(it)}`).catch(() => (ccCache.delete(k), { size: 2, cues: [] }));
    ccCache.set(k, p);
  }
  return p;
}

/**
 * 依後台設定穿插（杜杜龍 2026-12-22 改成兩種各自設定）：每 edm 支插一頁「課表與 EDM」、每 picks 支插一頁「為你推薦」（0＝不插）；
 * 訪客每 promo 支插一張「登入的好處」頁（0＝不插）。同一個位置有兩種以上時只放一頁（順序：課表與 EDM → 為你推薦 → 介紹頁），其他往後挪一支，不連在一起。
 */
function buildRows(items: { item: ReelItem; key: string }[], edm: number, picks: number, promo: number): Row[] {
  const rows: Row[] = [];
  const due = { edm: false, picks: false, promo: false };
  items.forEach((x, i) => {
    rows.push({ key: x.key, item: x.item });
    const n = i + 1;
    if (edm > 0 && n % edm === 0) due.edm = true;
    if (picks > 0 && n % picks === 0) due.picks = true;
    if (promo > 0 && n % promo === 0) due.promo = true;
    if (due.edm) (rows.push({ key: `grid-edm-${x.key}`, grid: "edm" }), (due.edm = false));
    else if (due.picks) (rows.push({ key: `grid-picks-${x.key}`, grid: "picks" }), (due.picks = false));
    else if (due.promo) (rows.push({ key: `promo-${x.key}`, grid: "promo" }), (due.promo = false));
  });
  return rows;
}

export function ReelsScreen() {
  const { member, ready } = useSession();
  /**
   * 目前是誰（空字串＝訪客）。登入檢查還沒完成時先用這個瀏覽器上次登入的人（杜杜龍 2026-12-22）：以前剛打開一律先當訪客，
   * 等會員確認後整串重抓——會員的秒開快取讀不到、第一批推薦抓了兩次，第一支就慢好幾秒。
   */
  const who = member?.sub ?? (ready ? "" : BOOT_SUB);
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ reel?: string; at?: string; c?: string; rp?: string; lesson?: string }>();
  const [pageH, setPageH] = useState(0);
  /** 分享連結指定的那一支（沒有＝空字串）。 */
  const link = [params.reel, params.lesson, params.rp, params.c].map((v) => (typeof v === "string" ? v : "")).join("|").replace(/^\|+$/, "");
  const target = link && typeof params.at === "string" ? `${link}@${params.at}` : link; // 同一支、不同段也算另一個連結
  /** 這一頁被收掉過、又重新打開：放回剛才的清單和那一支（reel-memory.ts）。 */
  const [kept] = useState(() => (target ? null : keptReels(who)));
  const [list, setList] = useState<{ item: ReelItem; key: string }[]>(kept?.list ?? []);
  const [grid, setGrid] = useState(kept?.grid ?? { edm: 8, picks: 16, promo: 10 });
  const [loading, setLoading] = useState(!kept);
  const [error, setError] = useState<string | null>(null);
  /** 打開的分享連結密碼不對（杜杜龍 2026-12-23）：先蓋住、不播放，按「看其他短影音」才開始。 */
  const [badLink, setBadLink] = useState<{ text: string; wait: boolean } | null>(null);
  const [active, setActive] = useState(kept?.active ?? 0);
  /** 前後幾支可以開始預熱了（說明見下面「第一支開始播之前不預熱」）。 */
  const [firstUp, setFirstUp] = useState(false);
  const upFrom = useRef(kept?.active ?? 0);
  // 第一支真的動了，其他分頁才開始預先載入（app/_layout.tsx 的 warmTabChunks），不跟它搶網路和手機運算（杜杜龍 2026-12-23）。
  useEffect(() => {
    if (firstUp) markFirstFeed();
  }, [firstUp]);
  /** 使用者自己按了靜音（這次瀏覽期間）。 */
  const [userMuted, setUserMuted] = useState(false);
  /** 瀏覽器還不准有聲播放（使用者還沒點過）。 */
  const [blocked, setBlocked] = useState(soundBlocked);
  /**
   * 系統只不准「這一支」有聲（iPhone 的內嵌 YouTube 常這樣）：只有這一支改靜音，滑到下一支照樣試著開聲音
   * （杜杜龍 2026-12-23：以前停一次就整串都變靜音，開過聲音又自己變回去）。
   */
  const [quiet, setQuiet] = useState(-1);
  /** 剛剛因為「點任何地方就開聲音」打開的時間：同一次點擊接著又觸發「切換靜音」，不可以馬上又關掉（杜杜龍 2026-12-23 實測抓到）。 */
  const openedAt = useRef(0);
  const hushed = blocked || quiet === active;
  const muted = userMuted || hushed;
  // 每次進到短影音（包括從別的分頁回來）：回到預設有聲。
  /** 短影音在畫面上（分頁有焦點、網頁沒被切走）；離開＝全部暫停（杜杜龍 2026-12-22 第 27 項：靜音離開後還在背景播）。 */
  const nav = useNavigation();
  const [focused, setFocused] = useState(() => nav.isFocused());
  /** 同一時間只有一份短影音在動（reel-owner.ts）。 */
  const mine = useReelOwner(focused);
  const [visible, setVisible] = useState(true);
  const live = focused && visible;
  const activeRef = useRef(active);
  activeRef.current = active;
  // 全站播放器（課程頁、看完整版、音檔）正在播：短影音一律暫停，不能兩個同時有聲。
  const { playing: otherPlaying, track: otherTrack } = usePlayer();
  // 短影音頁面禁止出現迷你播放器（杜杜龍 2026-12-23）：只要停在短影音，全站播放器一有內容就直接關掉
  // （看完整版後按上一頁回來、從別頁切過來、重新開啟 App 時放回上次的影片，都走這裡）。播到哪裡課程頁離開時已經記住，再進去會從那裡接著播。
  useEffect(() => {
    if (focused && otherTrack) engine.close();
  }, [focused, otherTrack]);
  /**
   * iPhone 能同時開的影片很少（杜杜龍 2026-12-23：課程頁的影片一直轉瓢蟲）：離開短影音就先放掉前後幾支的播放器；
   * 別的頁面真的要播影片了，連畫面上這一支也放掉，回來再從同一秒接著播。其他手機、電腦維持原本的「停著等你回來」，回來最快。
   */
  const [gave, setGave] = useState(false);
  useEffect(() => {
    if (!IOS_WEB) return;
    if (focused) return void setGave(false);
    upFrom.current = activeRef.current;
    setFirstUp(false);
    if (otherTrack) setGave(true);
  }, [focused, otherTrack]);
  /**
   * 離開短影音時要不要暫停（杜杜龍 2026-12-22 第 27 項更正）：
   * 靜音狀態離開＝暫停所有播放器、停計時；有聲音狀態離開＝目前這一支繼續在背景播（像聽音檔，播完照常自動滑下一支），預載的照舊停著；
   * 別的頁面開始播其他影片／音檔＝暫停。
   * 杜杜龍 2026-12-22 再修正：預設離開一律暫停影片與聲音；只有在 設定 › 短影音播放 打開「離開後繼續播放聲音」才照上面的背景播。
   */
  const bgAudio = useReelBgAudio();
  const hold = otherPlaying || !!badLink || (!live && (muted || !bgAudio));
  /**
   * 離開很久再回來（杜杜龍 2026-12-22：離開 10 分鐘以上再回短影音會卡住不播、要重進一次；2026-12-23：回來要更快）：
   * - 只是在 App 裡逛別的頁面（網頁一直開著）：播放器還好好的，不論多久都**直接接著播**，不重建；
   *   萬一它沒反應或沒前進，ReelVideo 的看門狗 2～5 秒內就重建（以前離開 60 秒就一律重建，每次回來都要重等 3～4 秒）。
   * - 整個網頁被切到背景超過 COLD_MS：瀏覽器會把背景的影片連線與緩衝收走，播放器以為還在播其實停住了，回來一律重建（wake +1），這一段從頭播。
   * - 離開超過 4 小時（Mux 試看網址 6 小時到期）＝整串重新推薦。
   */
  const awayAt = useRef(0);
  const hiddenAt = useRef(0);
  const cold = useRef(false);
  const [wake, setWake] = useState(0);
  const [stale, setStale] = useState(0);
  useEffect(() => {
    if (!live) {
      // 有聲音在背景繼續播（設定打開「離開後繼續播放聲音」）＝播放器一直在動，回來不用重建。
      awayAt.current = muted || !bgAudio ? Date.now() : 0;
      return;
    }
    const gone = awayAt.current ? Date.now() - awayAt.current : 0;
    const dead = cold.current && gone > 0;
    awayAt.current = 0;
    cold.current = false;
    if (gone > 4 * 3600_000) setStale((n) => n + 1);
    if (dead || gone > 4 * 3600_000) {
      upFrom.current = active;
      setFirstUp(false); // 先讓畫面上這一支自己重建，它動了才重建前後幾支，不搶網路
      setWake((n) => n + 1);
    }
  }, [live]); // eslint-disable-line react-hooks/exhaustive-deps
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      setUserMuted(false);
      setBlocked(soundBlocked());
      setQuiet(-1);
      return () => setFocused(false);
    }, []),
  );
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const on = () => {
      const hidden = document.visibilityState === "hidden";
      if (hidden) hiddenAt.current ||= Date.now();
      else {
        if (hiddenAt.current && Date.now() - hiddenAt.current > COLD_MS) cold.current = true;
        hiddenAt.current = 0;
      }
      setVisible(!hidden);
    };
    document.addEventListener("visibilitychange", on);
    window.addEventListener("pagehide", on);
    window.addEventListener("pageshow", on);
    return () => {
      document.removeEventListener("visibilitychange", on);
      window.removeEventListener("pagehide", on);
      window.removeEventListener("pageshow", on);
    };
  }, []);
  // 被擋的時候：使用者點任何地方、做任何手勢就開聲音（瀏覽器把這些算「使用者有互動」）。
  useEffect(() => {
    if (!blocked || Platform.OS !== "web" || typeof window === "undefined") return;
    // 手指剛按下還不算（iPhone 會把聲音擋掉、以為系統不准）；放開、點下去才算。
    const open = () => {
      const ua = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation;
      if (ua && !ua.isActive) return;
      openedAt.current = Date.now();
      setBlocked(false);
    };
    const evs = ["pointerup", "touchend", "keydown", "click"] as const;
    for (const e of evs) window.addEventListener(e, open, { capture: true, passive: true });
    return () => {
      for (const e of evs) window.removeEventListener(e, open, { capture: true });
    };
  }, [blocked]);
  const [talk, setTalk] = useState<ReelItem | null>(null);
  // IG 式留言面板（杜杜龍 2026-12-22 第 28 項）：talkT＝面板打開的程度（0＝全螢幕短影音、1＝面板全開、影片縮成上方小卡），
  // 打開／收起是連續動畫；拖曳面板時跟著手指改，影片小卡同步放大縮小。
  const talkT = useRef(new Animated.Value(0)).current;
  const talkRef = useRef<ReelItem | null>(null);
  talkRef.current = talk;
  const openTalk = (it: ReelItem) => {
    talkT.stopAnimation();
    talkT.setValue(0);
    setTalk(it);
    Animated.timing(talkT, { toValue: 1, duration: 300, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  };
  const closeTalk = useCallback(
    (fromT?: number) => {
      talkT.stopAnimation();
      Animated.timing(talkT, { toValue: 0, duration: Math.round(260 * (fromT ?? 1)) + 40, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start(() => setTalk(null));
    },
    [talkT],
  );
  const winW = useWindowDimensions().width;
  const [about, setAbout] = useState<ReelItem | null>(null);
  const [share, setShare] = useState<ReelItem | null>(null);
  // 字幕開關（杜杜龍 2026-12-22）：預設打開；整個短影音共用，關了之後滑到下一支也維持關閉，下次打開 App 照上次的選擇。
  const [ccOn, setCcOnRaw] = useState(() => readCcPref());
  const setCcOn = (f: (v: boolean) => boolean) =>
    setCcOnRaw((v) => {
      const n = f(v);
      writeCcPref(n);
      return n;
    });
  const [collect, setCollect] = useState<ReelItem | null>(null);
  const [muteFlash, setMuteFlash] = useState(0);
  const cursor = useRef<string | null>(kept?.cursor ?? null);
  const round = useRef(kept?.round ?? 0);
  const seenRound = useRef(new Set<string>(kept?.seen));
  /** 還沒打開的分享連結（打開過、或使用者再按一次「短影音」重新推薦後就清掉，不會一直跳回那一支）。 */
  const want = useRef(target ? params : null);
  const busy = useRef(false);
  const gen = useRef(0);
  const tracker = useReelTracker(!!member);
  const listRef = useRef<FlatList<Row>>(null);
  /** 正在拖曳時間軸：暫停上下滑換支。 */
  const [scrubbing, setScrubbing] = useState(false);

  /** 讀下一批；這一輪讀完（cursor 沒了）就開新的一輪。 */
  const loadMore = useCallback(
    async (reset = false) => {
      if (busy.current && !reset) return;
      // 重新開始（登入狀態改變、再按一次首頁）時，還在路上的舊請求結果一律丟掉。
      const my = reset ? ++gen.current : gen.current;
      busy.current = true;
      try {
        let first: ReelItem | null = null;
        if (reset) {
          setBadLink(null);
          cursor.current = null;
          round.current = 0;
          seenRound.current = new Set();
          // 分享連結（杜杜龍 2026-12-22）：/reel/課程網址/教材永久編號?at=秒（→ /?rp=課程網址/編號&at=秒-密碼，先換回教材）；
          // 舊的 /?reel=教材&at=秒、早上預覽版的 /reel/代碼（→ /?c=代碼）照常打得開。
          const w = want.current;
          let id = typeof w?.reel === "string" ? w.reel : typeof w?.lesson === "string" ? w.lesson : "";
          let at = w?.at ? String(w.at) : "";
          if (!id && typeof w?.rp === "string" && w.rp) id = await reelIdOfPath(w.rp);
          if (!id && typeof w?.c === "string" && w.c) {
            const hit = await api<{ id: string; at: string }>("GET", `/reels/code/${encodeURIComponent(w.c)}`).catch(() => null);
            if (hit) {
              id = hit.id;
              at = hit.at;
            }
          }
          if (id) first = await api<ReelItem>("GET", `/reels/item?id=${encodeURIComponent(id)}${at ? `&t=${encodeURIComponent(at)}` : ""}`).catch((e: { code?: string; message: string }) => {
            if (my === gen.current && e.code?.startsWith("reel_pass_")) setBadLink({ text: e.message, wait: e.code === "reel_pass_wait" });
            return null;
          });
        }
        // 秒開（杜杜龍 2026-12-22：關掉 App 再打開，瓢蟲要等約 3 秒）：上次還沒看的幾支先放上去馬上播，新的一批回來接在後面。
        const saved = reset && !want.current ? readSnap(who) : null;
        const snap = saved?.items ?? null;
        if (snap && my === gen.current) {
          for (const it of snap) seenRound.current.add(it.id);
          snap.forEach((it, i) => fetchedAt.set(it.id, saved!.ats[i]!));
          setList(snap.map((it) => ({ item: it, key: `s-${it.id}` })));
          setLoading(false);
        }
        // 第一批：用開站時就先發出去的那一個請求（不用等畫面準備好才開始抓，杜杜龍 2026-12-22）。
        const pre = reset && !first ? takeEarlyFeed() : null;
        const r = (pre && (await pre.catch(() => null))) || (await api<ReelFeed>("GET", `/reels/feed${cursor.current ? `?cursor=${encodeURIComponent(cursor.current)}` : ""}`));
        for (const it of first ? [first, ...r.items] : r.items) fetchedAt.set(it.id, Date.now());
        if (my !== gen.current) return;
        setGrid({ edm: r.edmEvery ?? 8, picks: r.picksEvery ?? 16, promo: r.promoEvery ?? 0 });
        const fresh: { item: ReelItem; key: string }[] = [];
        if (first) (seenRound.current.add(first.id), fresh.push({ item: first, key: `0-${first.id}` }));
        for (const it of r.items) {
          if (seenRound.current.has(it.id)) continue;
          seenRound.current.add(it.id);
          fresh.push({ item: it, key: `${round.current}-${it.id}` });
        }
        if (r.cursor) cursor.current = r.cursor;
        else {
          // 這一輪全部出現過：下一批開新的一輪（同一堂會再出現；當天是同一段，隔天換）。
          cursor.current = null;
          round.current++;
          seenRound.current = new Set();
        }
        const marked = who ? fresh : fresh.map((x) => (guestLiked(x.item.id) ? { ...x, item: { ...x.item, liked: true } } : x));
        setList((x) => (reset && !snap ? marked : [...x, ...marked]));
        setError(null);
        if (reset) want.current = null;
      } catch (e) {
        if (my === gen.current) setError((e as Error).message);
      } finally {
        if (my === gen.current) {
          busy.current = false;
          setLoading(false);
        }
      }
    },
    [who],
  );

  /**
   * 什麼時候重新讀整串：第一次打開、換人登入、打開另一個分享連結。
   * 從別的頁面回來（網址變回單純的「/」）不算，停在剛才那一支（杜杜龍 2026-12-23）。看不到的那一份不讀，輪到它時才讀。
   */
  const asked = useRef<{ who: string; target: string } | null>(kept ? { who, target: "" } : null);
  useEffect(() => {
    const a = asked.current;
    if (!mine || (a && a.who === who && (!target || a.target === target))) return;
    asked.current = { who, target };
    want.current = target ? params : null;
    setLoading(true);
    setActive(0);
    void loadMore(true);
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [who, target, mine]); // eslint-disable-line react-hooks/exhaustive-deps
  // 記住看到哪裡：這一頁被收掉再打開時放回來。
  const secNow = useRef({ i: active, sec: kept?.sec ?? 0 });
  const secOf = (i: number) => (secNow.current.i === i ? secNow.current.sec : 0);
  useEffect(() => {
    if (mine && list.length) keepReels({ who, list, active, sec: secNow.current.i === active ? secNow.current.sec : 0, cursor: cursor.current, round: round.current, seen: seenRound.current, grid });
  }, [mine, who, list, active, grid]);
  useEffect(() => setQuiet(-1), [active]); // 滑到下一支、再滑回來：聲音重新試

  useEffect(() => {
    if (!stale) return;
    setActive(0);
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
    void loadMore(true);
  }, [stale]); // eslint-disable-line react-hooks/exhaustive-deps
  // 第一批就讀不到（會員中心或伺服器暫時沒有回答）：隔幾秒自己再讀，好了就直接播，不用使用者重新整理（杜杜龍 2026-12-23）。
  const [tries, setTries] = useState(0);
  const retry = useCallback(() => {
    setTries((n) => n + 1);
    void loadMore(true);
  }, [loadMore]);
  const stuck = !!error && !list.length;
  useEffect(() => {
    if (!stuck) return void setTries(0);
    const t = setTimeout(retry, Math.min(60_000, 4000 * 2 ** Math.min(tries, 4)));
    return () => clearTimeout(t);
  }, [stuck, tries, retry]);
  useReportAway("home", active > 0);
  // 開站時的瓢蟲等待畫面（embed-static.mjs 的 #hg-wait）：這一頁自己的瓢蟲畫好了才拿掉，中間不會空白（杜杜龍 2026-12-23）。
  useEffect(() => dropBootWait(), []);
  // 已經在首頁再按一次底部「首頁」＝回到第一支、重新推薦（和其他分頁一樣，lib/home-reset）。
  useEffect(
    () =>
      onHomeReset(() => {
        want.current = null;
        setActive(0);
        listRef.current?.scrollToOffset({ offset: 0, animated: false });
        void loadMore(true);
      }),
    [loadMore],
  );
  // 登入介紹頁只給訪客；登入後重新整理清單時自動消失。
  const rows = useMemo(() => buildRows(list, grid.edm, grid.picks, who ? 0 : grid.promo), [list, grid, who]);
  const cur = rows[active];
  /**
   * 第一支開始播之前不預熱後面幾支（杜杜龍 2026-12-22：安卓進首頁第一支要等約 3 秒）：以前三個播放器同時啟動，互相搶網路和手機運算。
   * 第一支動了、使用者已經往下滑、或等了 6 秒，才開始預熱。離開很久回來重建時也一樣（upFrom＝重建時停在第幾支）。
   */
  useEffect(() => {
    if (firstUp || !rows.length || (IOS_WEB && !focused)) return;
    if (active !== upFrom.current) return setFirstUp(true);
    const t = setTimeout(() => setFirstUp(true), 6000);
    return () => clearTimeout(t);
  }, [firstUp, active, rows.length > 0, focused]); // eslint-disable-line react-hooks/exhaustive-deps
  // 記下接下來還沒看的幾支（下次打開 App 秒開用）。
  useEffect(() => {
    const next = rows.slice(active + 1).flatMap((r) => (r.item ? [r.item] : [])).slice(0, SNAP_N);
    if (next.length) writeSnap(who, next);
  }, [active, rows.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // 離開短影音時停止停留計時（回來重新計時）。
    tracker.setActive(!hold && mine ? (cur?.item?.id ?? null) : null, cur?.item ? cur.item.clipEnd - cur.item.clipStart : 0);
    if (mine && asked.current && rows.length - active < 4) void loadMore();
  }, [active, rows.length, hold, mine]); // eslint-disable-line react-hooks/exhaustive-deps

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!pageH || !focused) return;
    const i = Math.max(0, Math.round(e.nativeEvent.contentOffset.y / pageH));
    if (i !== active) setActive(i);
    align();
  };
  /**
   * 每次都停在整頁的位置（杜杜龍 2026-12-23 iPhone 錄影：停下來時露出上一支或下一支的邊）：
   * 手指放開、不再捲動後還差一點，就自己補滑到最近的那一頁。畫面高度變了（轉橫、網址列收起）也一起對齊，不會跳到別支。
   */
  const touching = useRef(false);
  const settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const align = () => {
    if (Platform.OS !== "web") return;
    clearTimeout(settle.current);
    settle.current = setTimeout(() => {
      const el = listRef.current?.getScrollableNode() as HTMLElement | undefined;
      if (!el || !pageH || touching.current) return;
      const to = Math.round(el.scrollTop / pageH) * pageH;
      if (Math.abs(el.scrollTop - to) > 1) listRef.current?.scrollToOffset({ offset: to, animated: true });
    }, 220);
  };
  useEffect(() => () => clearTimeout(settle.current), []);
  useLayoutEffect(() => {
    if (pageH && focused) listRef.current?.scrollToOffset({ offset: activeRef.current * pageH, animated: false });
  }, [pageH, focused]);
  // 電腦滑鼠滾輪：強制一次一支（杜杜龍 2026-12-22；reel-wheel.ts）。
  useOneWheel(
    () => (listRef.current?.getScrollableNode() as HTMLElement | undefined) ?? null,
    !!pageH && rows.length > 0,
    (d) => {
      const to = active + d;
      if (scrubbing || talk || to < 0 || to >= rows.length) return;
      listRef.current?.scrollToIndex({ index: to, animated: true });
    },
  );
  /** 留言數（杜杜龍 2026-12-22 第 24 項：新增／刪除留言後立刻更新）：以這一筆教材計算（杜杜龍 2026-12-23）。 */
  const setComments = (id: string, n: number) => setList((x) => (x.some((y) => y.item.id === id && y.item.comments !== n) ? x.map((y) => (y.item.id === id ? { ...y, item: { ...y.item, comments: n } } : y)) : x));
  /**
   * 播完自動滑下一支（杜杜龍 2026-12-22 第 26 項，取代 2026-12-21「播完從頭無限重播、要手動滑」）：超派、至尊都一樣，平滑捲動。
   * 留言面板開著、正在拖曳時間軸時不滑（原地重播，下一次播完再判斷）。下一張是四格或登入介紹頁也照常滑過去，但那些頁本身不會自己滑走。
   */
  const autoNext = (index: number) => {
    if (index !== active || hold || talk || scrubbing || index + 1 >= rows.length) return;
    listRef.current?.scrollToIndex({ index: index + 1, animated: true });
  };
  const toggleMute = () => {
    // 被瀏覽器擋著時，第一次點＝開聲音（不是切成靜音）。
    if (hushed) return void (setBlocked(false), setQuiet(-1), setUserMuted(false), setMuteFlash((n) => n + 1));
    if (Date.now() - openedAt.current > 700) setUserMuted((m) => !m);
    setMuteFlash((n) => n + 1);
  };
  // 讚（杜杜龍 2026-12-23）：和課程頁是同一個讚、同一份狀態（features/likes）；在課程頁按的，回到這裡也一起變。訪客也可以按（杜杜龍 2026-12-22）。
  // 「誰說讚」跟著改（會員才有名字）：按讚＝自己排第一，收回＝拿掉自己。
  useLikeWatch(
    useCallback(
      (ids, s) =>
        setList((x) =>
          x.map((y) => {
            if (!ids.includes(y.item.id)) return y;
            const rest = (y.item.likers ?? []).filter((k) => !k.me);
            const likers = member && s.on ? [{ name: member.name || "我", avatar: member.avatarUrl ?? null, me: true as const }, ...rest].slice(0, 3) : rest;
            return { ...y, item: { ...y.item, liked: s.on, likes: s.n, likers } };
          }),
        ),
      [member],
    ),
  );
  const like = (it: ReelItem) => sendLike(it.id, { on: it.liked, n: it.likes }, it.likes, member?.sub ?? "", true);
  const subscribe = async (it: ReelItem) => {
    if (!member) return void openTab({ pathname: "/me", params: { next: "/" } });
    const kind = it.subKind;
    try {
      const r = await api<{ subscribed: boolean }>("POST", `/${kind}-subscription`, { [kind]: kind === "series" ? it.series : it.courseId });
      // 訂閱人數跟著加減（同一個系列／課程的每一支一起變）。
      setList((x) => x.map((y) => ((kind === "series" ? y.item.series === it.series : y.item.courseId === it.courseId) && y.item.subKind === kind ? { ...y, item: { ...y.item, subscribed: r.subscribed, subs: Math.max(0, (y.item.subs ?? 0) + (r.subscribed === y.item.subscribed ? 0 : r.subscribed ? 1 : -1)) } } : y)));
      showFlash({
        icon: <Ionicons name={r.subscribed ? "notifications" : "notifications-off-outline"} size={FLASH_ICON - 3} color={r.subscribed ? "#E0A800" : "#8A8A8A"} />,
        title: r.subscribed ? "已訂閱" : "已取消訂閱",
        body: r.subscribed ? (kind === "series" ? "這個系列有新課程上架會通知你" : "這門課有新章節或新教材會通知你") : "不會再收到通知",
      });
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  const openFull = (it: ReelItem) => {
    tracker.opened(it.id);
    router.push(it.href as never);
  };

  // 分享網址（杜杜龍 2026-12-22）：/reel/課程網址/教材永久編號?at=秒-密碼——用課程頁原本的網址和教材永久編號，不另外配代碼；秒數和三位數密碼放在網址上（密碼由伺服器給，杜杜龍 2026-12-23）。
  // 參數不可以用 t：首頁的 ?t= 是「加入主畫面」登入通行證（install-manifest.tsx 會把它拿掉、central.ts 會拿去兌換），所以用 at。
  const sharePaths = useRef(new Map<string, string>());
  const [sharePathOf, setSharePathOf] = useState("");
  /** sec＝按分享當下正在播的那一秒：伺服器同時在背景擷取這個畫面當 LINE 預覽圖（杜杜龍 2026-12-22）。 */
  const openShare = async (it: ReelItem, sec: number) => {
    const k = `${it.id}/${it.clipStart}`;
    let path = sharePaths.current.get(k);
    if (!path) {
      path = await api<{ path: string }>("GET", `/reels/share-path?id=${encodeURIComponent(it.id)}&at=${clipAt(it)}&sec=${Math.round(sec * 10) / 10}`).then((r) => r.path).catch(() => "");
      if (path) sharePaths.current.set(k, path);
    }
    setSharePathOf(path ? `${path}${path.includes("?") ? "&" : "?"}at=${clipAt(it)}` : `/?reel=${encodeURIComponent(it.id)}&at=${clipAt(it)}`);
    setShare(it);
  };

  return (
    // 留言面板開著時主選單收起來、畫面變高；短影音每一頁的高度維持不變（不然整串會跳動），多出來的底部由面板蓋住。
    <View
      {...NO_PULL}
      style={styles.root}
      onLayout={(e) => {
        const h = Math.floor(e.nativeEvent.layout.height);
        if (h > 0 && !talkRef.current) setPageH(h); // 別的頁面蓋在上面時高度會變 0：不理它，不然整串拆掉重來、回來又從第一支開始（杜杜龍 2026-12-23）
      }}
      onTouchStart={() => void (touching.current = true)}
      onTouchEnd={() => ((touching.current = false), align())}
      onTouchCancel={() => ((touching.current = false), align())}
    >
      {(loading && !list.length) || (rows.length && !pageH) ? (
        <View pointerEvents="none" style={styles.flashWrap}>
          <WaitBug />
        </View>
      ) : !rows.length ? (
        <View style={styles.emptyWrap}>{error ? <ErrorView message={error} onRetry={retry} /> : <EmptyState icon="film-outline" title="這裡還沒有影片" />}</View>
      ) : pageH ? (
        <FlatList
          ref={listRef}
          data={rows}
          keyExtractor={(r) => r.key}
          pagingEnabled
          scrollEnabled={!scrubbing && !talk}
          style={{ height: pageH, flexGrow: 0 }}
          snapToInterval={pageH}
          snapToAlignment="start"
          decelerationRate="fast"
          disableIntervalMomentum
          showsVerticalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={32}
          getItemLayout={(_, i) => ({
            length: pageH,
            offset: pageH * i,
            index: i,
          })}
          initialScrollIndex={kept?.active || undefined}
          windowSize={5}
          initialNumToRender={3}
          maxToRenderPerBatch={3}
          removeClippedSubviews={Platform.OS !== "web"}
          renderItem={({ item: r, index }) => (
            // 一次只能滑一篇（杜杜龍 2026-12-22 回報用力滑會一次跳好幾篇）：手機 App 靠 disableIntervalMomentum；
            // 瀏覽器（網頁版）靠每一頁的 scroll-snap-stop: always——不管滑多大力，都會停在下一頁。
            <View style={[{ height: pageH }, WEB_SNAP_ONE]}>
            {r.grid === "picks" ? (
              <ReelPicksPage height={pageH} topPad={insets.top} />
            ) : r.grid === "promo" ? (
              <ReelPromoPage height={pageH} topPad={insets.top} active={index === active} />
            ) : r.grid === "edm" ? (
              <ReelEdmPage height={pageH} topPad={insets.top} />
            ) : r.item ? (
              <ReelPage
                it={r.item}
                height={pageH}
                topPad={insets.top}
                active={index === active}
                wake={wake}
                off={!mine || (gave && !focused)}
                from={secOf(index)}
                onSec={(sec) => ((secNow.current = { i: index, sec }), keepSec(sec))}
                onTimed={(ms, ok) => tracker.timed(r.item!.id, ms, ok)}
                warm={firstUp && ((index > active && index <= active + WARM) || (index < active && index >= active - KEEP_BEHIND))}
                onStart={() => setFirstUp(true)}
                muted={muted}
                muteFlash={index === active ? muteFlash : 0}
                onToggleMute={toggleMute}
                ccOn={ccOn}
                onToggleCc={() => setCcOn((v) => !v)}
                onSoundBlocked={() => (soundBlocked() ? setBlocked(true) : setQuiet(index))}
                onScrub={setScrubbing}
                onEnded={() => autoNext(index)}
                paused={hold}
                talkT={talk && index === active ? talkT : undefined}
                onCloseTalk={() => closeTalk()}
                onLike={() => void like(r.item!)}
                onWatched={() => {
                  // 算到一次觀看：畫面上的「觀看次數」馬上 +1（不必等重新整理，杜杜龍 2026-12-22）。
                  const id = r.item!.id;
                  if (tracker.watched(id)) setList((x) => x.map((y) => (y.item?.id === id ? { ...y, item: { ...y.item, views: y.item.views + 1 } } : y)));
                }}
                onTalk={() => openTalk(r.item!)}
                onShare={(sec) => void openShare(r.item!, sec)}
                onCollect={() => (member ? setCollect(r.item!) : flashText("登入後才能加到我的清單"))}
                onSubscribe={() => void subscribe(r.item!)}
                onAbout={() => setAbout(r.item!)}
                onFull={() => openFull(r.item!)}
              />
            ) : null}
            </View>
          )}
        />
      ) : null}
      {/* 左上角寰宇 logo＋「寰宇行動大學」流光字（杜杜龍 2026-12-22；和設定頁、登入面板同一個 BrandTitle，縮小、固定深色色階）；開留言時影片縮到上方，先藏起來。 */}
      {/* 最上面一層由黑變透明的漸層（杜杜龍 2026-12-22）：影片上方是白底或亮色時，logo 和「寰宇行動大學」字也永遠清楚。 */}
      {/* 訪客登入頁（天空藍底）不壓黑，品牌字改用淺色底的深色色階。 */}
      {!talk && pageH && cur?.grid !== "promo" ? <Shade top height={insets.top + 16 + AVATAR_SIZE + 44} width={winW - splitPanelW(winW, pageH)} /> : null}
      {!talk ? (
        <View pointerEvents="none" style={[styles.brand, { top: insets.top + 16 }]}>
          <BrandTitle scale={0.62} dark={cur?.grid !== "promo"} light={cur?.grid === "promo"} logoSize={AVATAR_SIZE} gap={INFO_GAP} />
        </View>
      ) : null}
      {/* 瀏覽器擋下有聲播放時：畫面中央「點一下開聲音」（點任何地方都會開）。 */}
      {hushed && !userMuted && cur?.item && Platform.OS === "web" ? (
        <View pointerEvents="none" style={[styles.soundWrap, { right: splitPanelW(winW, pageH) }]}>
          <View style={styles.soundPill}>
            <Ionicons name="volume-high" size={22} color={WHITE} />
            <Text style={styles.soundText}>點一下開聲音</Text>
          </View>
        </View>
      ) : null}
      {talk && pageH ? (
        <TalkPanel
          it={talk}
          t={talkT}
          top={(() => {
            const b = compactBox(winW, pageH, insets.top, talk.ratio ?? 16 / 9);
            return b.top + b.h + 8;
          })()}
          onClose={closeTalk}
          onCount={(n) => setComments(talk.id, n)}
        />
      ) : null}
      {about ? (
        <BottomSheet onClose={() => setAbout(null)}>
          <SheetScroll>
            <AppText variant="headline">{about.title}</AppText>
            <AppText tone="muted" variant="caption">
              {[about.seriesTitle, about.courseTitle].filter(Boolean).join(" ・ ")}
              {about.date ? `　${about.date}` : ""}
            </AppText>
            {about.description ? (
              <AppText selectable style={{ marginTop: space.sm }}>
                {about.description}
              </AppText>
            ) : null}
            <View style={{ height: space.md }} />
            <CommentBoard courseId={about.courseId} lessonId={about.id} playing={{ id: about.id, title: about.title, at: reelSec(about.id) }} onCount={(n) => setComments(about.id, n)} />
          </SheetScroll>
        </BottomSheet>
      ) : null}
      {share ? <InvitePanel title={share.title} path={sharePathOf} parts={[share.seriesTitle, share.courseTitle, share.title]} reelSec={share.clipEnd - share.clipStart} onClose={() => setShare(null)} /> : null}
      {collect ? <AddToListSheet target={{ kind: "lesson", ref: collect.id, ref2: collect.courseId }} title={collect.title} onClose={() => setCollect(null)} /> : null}
      {badLink ? <BadLink {...badLink} onGo={() => setBadLink(null)} /> : null}
    </View>
  );
}

/** 分享連結的密碼不對（或猜錯太多次）：不播放那一支，說明原因＋「看其他短影音」（杜杜龍 2026-12-23）。 */
function BadLink({ text, wait, onGo }: { text: string; wait: boolean; onGo: () => void }) {
  return (
    <View style={styles.badLink}>
      <Ionicons name="link-outline" size={54} color={DIM} />
      <Text style={styles.badLinkTitle}>{text}</Text>
      <Text style={styles.badLinkSub}>{wait ? "這段時間可以先看其他影片。" : "請對方再分享一次，或直接看其他影片。"}</Text>
      <Pressable accessibilityRole="button" onPress={onGo} style={({ pressed }) => [styles.badLinkBtn, { opacity: pressed ? 0.8 : 1 }]}>
        <Ionicons name="play" size={20} color="#000000" />
        <Text style={styles.badLinkBtnText}>看其他短影音</Text>
      </Pressable>
    </View>
  );
}

/**
 * 等待時的瓢蟲（白色圓底，疊在黑底、封面、影片上都看得清楚）。一定要指定 size：沒指定的瓢蟲會被全站「同一時間只播一個讀取動畫」
 * 收掉——別的分頁（看不到的）正在讀取時，這裡就只剩一個白圓、瓢蟲不見了（杜杜龍 2026-12-23 回報）。
 */
function WaitBug() {
  return (
    <View style={styles.wait}>
      <LoadingLadybug size={52} />
    </View>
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

/** 頭像右邊第二行的訂閱數、觀看次數：超過一千用 K（1.2K、15K、1.2M；杜杜龍 2026-12-22）。 */
export function kText(n: number): string {
  const v = Math.max(0, Math.floor(n || 0));
  const fmt = (x: number) => (x < 10 ? String(Math.floor(x * 10) / 10) : String(Math.floor(x)));
  if (v >= 1_000_000) return `${fmt(v / 1_000_000)}M`;
  if (v >= 1000) return `${fmt(v / 1000)}K`;
  return String(v);
}

/** 底部暗化，讓白字在亮的畫面上也看得清楚。下方的文字集中在最下面四成，那一段要夠深（杜杜龍 2026-12-23：白色封面上看不清楚）。 */
function Shade({ top, height, width }: { top?: boolean; height?: number; /** 橫拿時右邊是資訊欄，不可以蓋到（字會變灰）。 */ width?: number }) {
  const id = top ? "reelShadeTop" : "reelShade";
  return (
    <Svg pointerEvents="none" width={width ?? "100%"} height={top ? height ?? 120 : "45%"} style={top ? { position: "absolute", left: 0, top: 0 } : { position: "absolute", left: 0, right: 0, bottom: 0 }} preserveAspectRatio="none" viewBox="0 0 1 1">
      <Defs>
        <LinearGradient id={id} x1="0" y1={top ? "1" : "0"} x2="0" y2={top ? "0" : "1"}>
          <Stop offset="0" stopColor="#000" stopOpacity="0" />
          <Stop offset="0.45" stopColor="#000" stopOpacity="0.5" />
          <Stop offset="1" stopColor="#000" stopOpacity={top ? "0.75" : "0.85"} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="1" height="1" fill={`url(#${id})`} />
    </Svg>
  );
}

/** 右側按鈕後面一條由右往左變透明的暗底：白色封面上也看得到圖示和數字（杜杜龍 2026-12-23）。 */
function SideShade() {
  return (
    <Svg pointerEvents="none" width={104} height={SIDE_BOTTOM + 430} preserveAspectRatio="none" viewBox="0 0 1 1" style={{ position: "absolute", right: 0, bottom: 0 }}>
      <Defs>
        <LinearGradient id="reelShadeSide" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#000" stopOpacity="0" />
          <Stop offset="1" stopColor="#000" stopOpacity="0.55" />
        </LinearGradient>
        <LinearGradient id="reelShadeSideFade" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#000" />
          <Stop offset="0.25" stopColor="#fff" />
        </LinearGradient>
        <Mask id="reelShadeSideMask">
          <Rect x="0" y="0" width="1" height="1" fill="url(#reelShadeSideFade)" />
        </Mask>
      </Defs>
      <Rect x="0" y="0" width="1" height="1" fill="url(#reelShadeSide)" mask="url(#reelShadeSideMask)" />
    </Svg>
  );
}

/** 單一支短影音的整頁畫面；影片來源測試的短影音試播（features/source-lab/reel-lab.tsx）也用同一個，不可另做一份。 */
function ReelPage(p: {
  it: ReelItem;
  height: number;
  topPad: number;
  active: boolean;
  /** 預熱：先建好播放器、緩衝到起點，不播。 */
  warm: boolean;
  /** 放掉播放器（看不到的那一份、iPhone 上別的頁面在播影片）；拿回來時從同一秒接著播。 */
  off?: boolean;
  /** 第一次從這一段的第幾秒開始播。 */
  from?: number;
  onSec?: (sec: number) => void;
  /** 等了幾毫秒才開始播（ok＝false：沒等到就滑走了）。 */
  onTimed?: (ms: number, ok: boolean) => void;
  muted: boolean;
  muteFlash: number;
  onToggleMute: () => void;
  /** 字幕開關（杜杜龍 2026-12-22：右側工具列最下面；整個短影音共用一個開關）。 */
  ccOn: boolean;
  onToggleCc: () => void;
  /** 影片真的開始動了。 */
  onStart: () => void;
  onLike: () => void;
  onTalk: () => void;
  /** 傳目前播到影片的第幾秒。 */
  onShare: (sec: number) => void;
  onCollect: () => void;
  onSubscribe: () => void;
  onAbout: () => void;
  onFull: () => void;
  /** 播放滿 3 秒（算一次觀看）。 */
  onWatched: () => void;
  /** 瀏覽器擋下有聲播放（改成靜音播了）。 */
  onSoundBlocked: () => void;
  /** 開始／結束拖曳時間軸。 */
  onScrub: (on: boolean) => void;
  /** 這一段播完。 */
  onEnded: () => void;
  /** 離開短影音：暫停在原位置。 */
  paused: boolean;
  /** 離開超過 60 秒再回來就 +1：畫面上這一支和預熱中的播放器全部重建（這一段從頭播）。 */
  wake: number;
  /** 留言面板開著：打開程度（0→1），影片依比例從全螢幕連續縮成上方的圓角小卡。 */
  talkT?: Animated.Value;
  /** 點一下影片小卡＝收起留言面板。 */
  onCloseTalk?: () => void;
}) {
  const { it } = p;
  const profile = useModeProfile();
  const [playing, setPlaying] = useState(false);
  /** 從「輪到這一支」到「真的動了」幾毫秒（後台「短影音成效」看各種手機要等多久，杜杜龍 2026-12-23）。 */
  const t0 = useRef(0);
  /** 影片自己動不了，請使用者「點一下播放」（怎麼點見 reel-video-props.ts 的 ReelAsk）。 */
  const [stuck, setStuck] = useState<ReelAsk | false>(false);
  const tap = useRef<(() => void) | null>(null);
  /** 目前播到這一段第幾秒：播放器被放掉、重建後從這裡接著播；滑走就歸零（下次從頭播）。 */
  const at = useRef(p.from ?? 0);
  /** 播到一半停住了（網路慢、剛從別的頁面回來）：影片畫面留著，上面疊瓢蟲。 */
  const [slow, setSlow] = useState(false);
  const [pos, setPos] = useState({
    sec: 0,
    len: Math.max(1, it.clipEnd - it.clipStart),
    abs: it.clipStart,
  });
  const [flash, setFlash] = useState(false);
  const [infoH, setInfoH] = useState(84); // 左下資訊的實際高度：字幕排在它正上方
  const [cc, setCc] = useState<Cues | null>(null);
  const inList = useMark({ kind: "lesson", ref: it.id }) > 0;
  const canPlay = it.playable && Platform.OS === "web";
  const mounted = canPlay && !p.off && (p.active || p.warm);
  useEffect(() => {
    if (!p.active) at.current = 0;
  }, [p.active]);
  const { onTimed } = p;
  useEffect(() => {
    if (!canPlay || !p.active || p.paused || p.off || playing) return;
    const at0 = (t0.current = performance.now());
    return () => {
      if (t0.current !== at0) return;
      t0.current = 0;
      const ms = performance.now() - at0;
      if (ms > 3000) onTimed?.(ms, false); // 等超過 3 秒還沒動就走了
    };
  }, [p.active, p.paused, p.off]); // eslint-disable-line react-hooks/exhaustive-deps
  // 滑走、播放器被放掉或整個重建（離開很久回來）：先回到封面＋瓢蟲，新的播放器從剛才那一秒接著播。
  useEffect(() => {
    if (!p.active || p.off) (setPlaying(false), setStuck(false), setSlow(false));
  }, [p.active, p.off]);
  useEffect(() => {
    if (p.wake && p.active) (setPlaying(false), setStuck(false));
  }, [p.wake]); // eslint-disable-line react-hooks/exhaustive-deps
  // 字幕：畫面上這支或預熱中的才去拿（同一段只拿一次）。
  useEffect(() => {
    if (!mounted || cc) return;
    let off = false;
    void cuesOf(it).then((r) => !off && setCc(r));
    return () => void (off = true);
  }, [mounted, it.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // 中央黑色靜音鈕跟著 YouTube 自己的暫停圖示一起出現、一起消失（杜杜龍 2026-12-22）：
  // YouTube 只在開始播放／換支的那一下冒出圖示、約 1 秒後淡掉，所以黑鈕也只在播放狀態改變後顯示 1.5 秒。
  const [ytCover, setYtCover] = useState(false);
  useEffect(() => {
    if (!(p.active && playing && it.media === "youtube")) return void setYtCover(false);
    setYtCover(true);
    const t = setTimeout(() => setYtCover(false), YT_ICON_MS);
    return () => clearTimeout(t);
  }, [p.active, playing, it.media]);
  useEffect(() => {
    if (!p.muteFlash) return;
    setFlash(true);
    const t = setTimeout(() => setFlash(false), 700);
    return () => clearTimeout(t);
  }, [p.muteFlash]);
  const poster = it.posterUrl ? resolveUrl(it.posterUrl) : null;
  // 影片寬高比（杜杜龍 2026-12-22）：橫式影片在直式手機上不上下置中，往上擺，資訊卡緊接在影片下方。
  // YouTube 一律當 16:9；Mux 先看封面圖、載入影片後用影片本身的比例。
  // 量到的比例記在記憶體（同一支重新建立時直接用，不再先用預設 16:9 排版再跳）。
  const [ratio, setRatioState] = useState(it.ratio ?? ratioSeen.get(it.id) ?? 16 / 9);
  const setRatio = useCallback((r: number) => (ratioSeen.set(it.id, r), setRatioState(r)), [it.id]);
  const [pageW, setPageW] = useState(0);
  const [seek, setSeek] = useState<{ t: number; n: number } | null>(null);
  useEffect(() => {
    if (it.ratio || ratioSeen.has(it.id) || it.media !== "mux" || !poster || Platform.OS !== "web") return;
    let off = false;
    RNImage.getSize(
      poster,
      (w, h) => !off && w > 0 && h > 0 && setRatio(w / h),
      () => undefined,
    );
    return () => void (off = true);
  }, [poster, it.media]); // eslint-disable-line react-hooks/exhaustive-deps
  const st = stageBox(pageW, p.height, p.topPad, ratio);
  const T = p.talkT;
  const mini = compactBox(pageW, p.height, p.topPad, ratio);
  const lerp = (a: number, b: number) => T!.interpolate({ inputRange: [0, 1], outputRange: [a, b] });
  const stageStyle = T ? { position: "absolute" as const, left: lerp(0, mini.box.left), top: lerp(st.top, mini.top), width: lerp(pageW, mini.box.width), height: lerp(st.h, mini.h), borderRadius: lerp(0, 16) } : st.box;
  const fade = T ? { opacity: T.interpolate({ inputRange: [0, 0.6], outputRange: [1, 0], extrapolate: "clamp" }) } : null;
  const thumb = useThumb();
  const avatar = it.avatarUrl ? thumb(resolveUrl(it.avatarUrl), AVATAR_SIZE) : null; // 頭像只有 34 點，抓縮圖就好，不跟影片搶網路（杜杜龍 2026-12-23）
  const hasCc = !!cc?.cues.length;
  const cue = p.active && playing && cc && p.ccOn ? cc.cues.find((c) => pos.abs >= c.s && pos.abs < c.e) : undefined;
  const left = Math.max(0, Math.ceil(pos.len - pos.sec));
  return (
    <View style={{ height: p.height, backgroundColor: "#000", overflow: "hidden" }} onLayout={(e) => setPageW(Math.floor(e.nativeEvent.layout.width))}>
      {/* 影片框：直式＝滿版；橫式＝偏上（見 stageBox）。YouTube 播放器上下多出 cropPad 由框裁掉，YouTube 自己的標題列、標誌、連結鈕都看不到。
          影片框在最底層（zIndex 0），右側按鈕、資訊卡、時間軸一律疊在影片上面（杜杜龍 2026-12-22：靜音、讚被影片蓋住）。 */}
      <Animated.View pointerEvents="none" style={[styles.stage, stageStyle]}>
        {mounted ? (
          <ReelVideo
            key={`w${p.wake}`}
            from={p.active ? at.current : 0}
            tap={tap}
            through={stuck === "through"}
            onStuck={setStuck}
            onSlow={setSlow}
            onRebuild={() => setPlaying(false)}
            cropPad={st.pad}
            onAspect={setRatio}
            seek={seek}
            onEnded={p.onEnded}
            paused={p.paused}
            kind={it.media}
            videoId={it.youtubeId}
            src={it.muxUrl}
            clipped={it.media === "mux" && !it.lab && !it.whole}
            start={it.clipStart}
            end={it.clipEnd}
            active={p.active}
            muted={p.muted}
            onProgress={(sec, len, abs) => {
              setPos({ sec, len, abs });
              if (p.active) (Object.assign(reelAt, { id: it.id, sec: abs }), (at.current = sec), p.onSec?.(sec));
              if (sec >= 3) p.onWatched();
            }}
            onPlaying={() => {
              setPlaying(true);
              p.onStart();
              if (t0.current) p.onTimed?.(performance.now() - t0.current, true);
              t0.current = 0;
            }}
            onSoundBlocked={p.onSoundBlocked}
          />
        ) : null}
        {/* 封面：蓋在播放器上面，影片真的開始播之前一直顯示（不會黑畫面）；原始比例置中。播放器本身不能藏（YouTube 看不見就不自動播）。 */}
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "#000", alignItems: "center", justifyContent: "center", opacity: playing ? 0 : 1 }]}>
          {/* 封面框＝影片實際會顯示的大小與比例（伺服器給的 it.ratio），封面圖用 cover 填滿這個框：
              YouTube 直式影片的縮圖是橫式加黑邊，以前用 contain 會先顯示成「橫式縮小」再跳成直式全螢幕（杜杜龍 2026-12-22 錄影回報）。 */}
          {poster ? <Image source={{ uri: poster }} resizeMode="cover" style={fitBox(st.w, st.h, ratio)} /> : <ThumbFallback size={96} />}
        </View>
        {/* 等待開始播放、播到一半停住等資料：疊瓢蟲動畫，才不會以為當機。 */}
        {p.active && canPlay && (!playing || stuck || slow) ? (
          <View pointerEvents="none" style={styles.flashWrap}>
            {stuck ? (
              <View style={styles.soundPill}>
                <Ionicons name="play" size={22} color={WHITE} />
                <Text style={styles.soundText}>點一下播放</Text>
              </View>
            ) : (
              <WaitBug />
            )}
          </View>
        ) : null}
        {/* 橫式：字幕放在影片下緣裡面。 */}
        {cue && st.wide ? (
          <View pointerEvents="none" style={styles.ccIn}>
            <CaptionText text={cue.t} adminSize={cc?.size ?? 2} scale={profile.bigNav ? 1.3 : 1} />
          </View>
        ) : null}
      </Animated.View>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, fade]}>
        <Shade />
        {st.split ? null : <SideShade />}
      </Animated.View>
      {/* 點畫面中間＝切換靜音（不是暫停）。 */}
      {(stuck === "through" && !T ? aroundHole(pageW, p.height, st.top + st.h / 2) : [{ left: 0, right: 0, top: p.topPad, bottom: 0 }]).map((box, i) => (
        <Pressable key={i} accessibilityRole="button" accessibilityLabel={stuck ? "點一下播放" : p.muted ? "打開聲音" : "靜音"} onPress={T ? p.onCloseTalk : stuck ? () => tap.current?.() : canPlay ? p.onToggleMute : p.onFull} style={[{ position: "absolute" }, box]} />
      ))}
      {/* YouTube 影片中央會自己冒出「暫停」圖示（滑動時），短影音鎖住了 YouTube 本身的操作、按了沒用（杜杜龍 2026-12-22）：
          用共用圓鈕 CenterRound（黑色半透明、和 Mux 影片中央按鈕同一款、和 YouTube 的圖示一模一樣大）蓋住它，按了＝靜音／打開聲音；
          點畫面切換靜音的提示也是同一顆。 */}
      {canPlay && playing && ytCover && it.media === "youtube" && !T && pageW ? (
        <View pointerEvents="box-none" style={[styles.flashWrap, st.box, styles.over]}>
          <CenterRound icon={p.muted ? "volume-mute" : "volume-high"} label={p.muted ? "打開聲音" : "靜音"} onPress={p.onToggleMute} />
        </View>
      ) : flash && canPlay ? (
        <View pointerEvents="none" style={[styles.flashWrap, st.box, styles.over]}>
          <CenterRound icon={p.muted ? "volume-mute" : "volume-high"} />
        </View>
      ) : null}
      {!it.playable ? (
        <View pointerEvents="box-none" style={[styles.lockWrap, st.box]}>
          <View style={styles.lockBox}>
            <Ionicons name="film-outline" size={28} color={WHITE} />
            <Text style={styles.lockText}>{it.lockText ?? "影片暫時無法試看，點這裡看課程"}</Text>
            <Pressable accessibilityRole="button" onPress={p.onFull} style={styles.lockBtn}>
              <Text style={styles.lockBtnText}>{it.lab ? "用官方播放器看" : "看課程"}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      {/* 留言面板開著（IG 樣式）：影片縮成上方圓角小卡繼續播（點小卡＝收起），右下只留靜音小圓鈕；
          其他按鈕、資訊、時間軸淡出，往下拉面板時跟著淡入。 */}
      {T ? (
        <>
          {canPlay ? (
            <Animated.View style={[styles.miniMute, { left: mini.box.left + mini.box.width - 26, top: mini.top + mini.h - 50, opacity: T.interpolate({ inputRange: [0.7, 1], outputRange: [0, 1], extrapolate: "clamp" }) }]}>
              <Pressable accessibilityRole="button" accessibilityLabel={p.muted ? "打開聲音" : "靜音"} onPress={p.onToggleMute} style={styles.miniMuteIn}>
                <Ionicons name={p.muted ? "volume-mute" : "volume-high"} size={20} color={WHITE} />
              </Pressable>
            </Animated.View>
          ) : null}
          {/* 小卡右側：讚（照 IG 截圖：愛心＋數字）。 */}
          <Animated.View style={[styles.miniLike, { top: mini.top + mini.h - 110, opacity: T.interpolate({ inputRange: [0.7, 1], outputRange: [0, 1], extrapolate: "clamp" }) }]}>
            <SideBtn label={it.liked ? `已按讚（${it.likes}），按一下收回` : `按讚（${it.likes}）`} count={it.likes ? countText(it.likes) : undefined} onPress={p.onLike}>
              <ThumbIcon on={it.liked} />
            </SideBtn>
          </Animated.View>
        </>
      ) : null}
      <Animated.View pointerEvents={T ? "none" : "box-none"} style={[StyleSheet.absoluteFill, fade]}>
        {/* 字幕（杜杜龍 2026-12-22）：有時間軸就預設顯示，右側工具列的 CC 鈕可以關掉，只顯示這一段，放在下方資訊區塊上方。樣式照「字幕設定」，至尊模式放大。 */}
        {cue && !st.wide ? (
          <View pointerEvents="none" style={[styles.ccWrap, { bottom: INFO_BOTTOM + infoH + 10 }]}>
            <CaptionText text={cue.t} adminSize={cc?.size ?? 2} scale={profile.bigNav ? 1.3 : 1} />
          </View>
        ) : null}
        {/* 橫拿手機：右邊一整欄（資訊在上、看完整版接著、按鈕一排在最下面）；直拿：各自疊在影片上。 */}
        <View pointerEvents="box-none" style={st.split ? [styles.panel, { width: st.split }] : StyleSheet.absoluteFill}>
        {/* 右側按鈕（由上往下）：讚、留言、分享、加到我的清單、字幕、音量（最下面）。 */}
        <View style={st.split ? styles.sideRow : styles.sideCol}>
          <SideBtn label={it.liked ? `已按讚（${it.likes}），按一下收回` : `按讚（${it.likes}）`} count={it.likes ? countText(it.likes) : undefined} onPress={p.onLike}>
            <ThumbIcon on={it.liked} />
          </SideBtn>
          <SideBtn label={`留言（${it.comments}）`} count={it.comments ? countText(it.comments) : undefined} onPress={p.onTalk}>
            <Ionicons name="chatbubble-outline" size={30} color={WHITE} style={{ transform: [{ scaleX: -1 }] }} />
          </SideBtn>
          <SideBtn label="分享（邀請）" onPress={() => p.onShare(pos.abs)}>
            <ShareIcon size={30} color={WHITE} uiOnly />
          </SideBtn>
          <SideBtn label={inList ? "已加到我的清單" : "加到我的清單"} onPress={p.onCollect}>
            <ListIcon size={30} color={WHITE} added={inList} />
          </SideBtn>
          {/* 字幕開關（杜杜龍 2026-12-22）：圖示和網站影片播放器同一個（CcIcon）；這支沒有字幕時淡色、按了沒反應。 */}
          <SideBtn label={hasCc ? (p.ccOn ? "關閉字幕" : "開啟字幕") : "這支影片還沒有字幕"} onPress={hasCc ? p.onToggleCc : () => undefined}>
            <View style={{ opacity: hasCc ? 1 : 0.4 }}>
              <CcIcon on={p.ccOn && hasCc} size={32} />
            </View>
          </SideBtn>
          {/* 音量開關放在最下面最後一個（杜杜龍 2026-12-22）。 */}
          {canPlay ? (
            <SideBtn label={p.muted ? "打開聲音" : "靜音"} onPress={p.onToggleMute}>
              <Ionicons name={p.muted ? "volume-mute" : "volume-high"} size={28} color={WHITE} />
            </SideBtn>
          ) : null}
        </View>
        {/* 左下：課程封面圓圖＋系列名稱＋課程名稱＋訂閱；說明一行；看完整版。 */}
        <View
          onLayout={(e) => setInfoH(Math.round(e.nativeEvent.layout.height))}
          style={st.split ? styles.infoSplit : [styles.info, st.wide ? { top: st.top + st.h + space.md, bottom: undefined } : styles.infoOver]}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: INFO_GAP }}>
            <View style={styles.avatar}>
              {/* 頭像順序：課程封面→系列封面→EDM→品牌 logo（圓形內完整顯示）→第一支影片縮圖→App 圖示（見 docs/rules/reels-home.md）。 */}
              {avatar ? <Image source={{ uri: avatar }} resizeMode="cover" style={StyleSheet.absoluteFill} /> : it.avatarBrand ? <BrandCover brand={it.avatarBrand} fill scheme="light" /> : <ThumbFallback size={20} />}
            </View>
            <View style={{ flexShrink: 1, minWidth: 0 }}>
              {/* 頭像右邊一律只放兩行（杜杜龍 2026-12-22）：系列名稱（沒有系列用課程名稱）；「訂閱 N・觀看次數 N」。
                  觀看次數＝這一支教材自己的（同一支影片切成好幾個教材各算各的，搭配「看完整版」）；訂閱＝訂閱鈕對象（系列或課程）的人數；都是真實數字，0 也照樣顯示。 */}
              <Text numberOfLines={1} style={styles.name}>
                {it.seriesTitle || it.courseTitle}
              </Text>
              <Text numberOfLines={1} style={styles.course}>
                {`訂閱 ${kText(it.subs ?? 0)} · 觀看次數 ${kText(it.views)}`}
              </Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityState={{ selected: it.subscribed }} accessibilityLabel={it.subscribed ? "已訂閱，再按一下取消" : `訂閱這個${it.subKind === "series" ? "系列" : "課程"}`} onPress={p.onSubscribe} hitSlop={6} style={[styles.subBtn, it.subscribed ? styles.subOn : null]}>
              <Text style={styles.subText}>{it.subscribed ? "已訂閱" : "訂閱"}</Text>
            </Pressable>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={`看說明：${it.title}`} onPress={p.onAbout} hitSlop={4}>
            {/* 頭像下方：課程名稱 – 教材名稱（杜杜龍 2026-12-22）；沒有系列（課程名稱已在頭像右邊）或兩者相同時只寫教材名稱。最多兩行。 */}
            <Text numberOfLines={st.split && p.height < 300 ? 1 : 2} style={styles.caption}>
              {it.seriesTitle && it.courseTitle && it.courseTitle !== it.title ? `${it.courseTitle} – ${it.title}` : it.title}
              {it.description ? <Text style={{ color: DIM }}>{`　${it.description.replace(/\s+/g, " ")}`}</Text> : null}
            </Text>
          </Pressable>
        </View>
        {/* 「看完整版」＋剩餘秒數黏成一組，左右置中、貼底（時間軸上方；杜杜龍 2026-12-22）。 */}
        <View pointerEvents="box-none" style={st.split ? styles.fullSplit : styles.fullRow}>
          {/* 誰說讚固定在「看完整版」正上方、左右置中（杜杜龍 2026-12-22：不要跟著說明文字一下高一下低；太長時往左右兩邊展開）。 */}
          <View pointerEvents="box-none" style={st.split ? styles.likersSplit : styles.likersWrap}>
            <LikersLine likers={it.likers ?? []} likes={it.likes} />
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={p.active && canPlay && playing ? `看完整版（這一段還剩 ${left} 秒）` : "看完整版"} onPress={p.onFull} style={styles.fullBtn}>
            <Ionicons name="play" size={15} color={WHITE} />
            <Text style={styles.fullText}>看完整版</Text>
            <Ionicons name="chevron-forward" size={15} color={WHITE} />
            {p.active && canPlay && playing ? (
              <>
                <View style={styles.fullSep} />
                <Text style={styles.left}>{`${left} 秒`}</Text>
              </>
            ) : null}
          </Pressable>
        </View>
        </View>
        {/* 底部時間軸（加粗，可拖曳／點一下跳到該處，只限這一段）。 */}
        {p.active && canPlay && playing ? (
          <Scrubber
            width={st.split ? pageW - st.split : pageW}
            sec={pos.sec}
            len={pos.len}
            onScrub={p.onScrub}
            onSeek={(t) => {
              setPos((x) => ({ ...x, sec: t }));
              setSeek((x) => ({ t, n: (x?.n ?? 0) + 1 }));
            }}
          />
        ) : null}
      </Animated.View>
    </View>
  );
}

/**
 * 底部時間軸（杜杜龍 2026-12-22）：平常 6 點粗；手指按住拖曳（或點一下）跳到那個位置，範圍只限這一段。
 * 拖曳時變 10 點粗、出現圓點把手與目前秒數，放開才跳過去繼續播。觸控區 32 點高（線條細也好按）；
 * 拖曳時攔住手勢（touch-action: none＋外面暫停上下滑），不會滑到下一支。
 */
function Scrubber({ width, sec, len, onSeek, onScrub }: { width: number; sec: number; len: number; onSeek: (t: number) => void; onScrub: (on: boolean) => void }) {
  // 時間軸只鋪在影片那一側（橫拿手機時右邊是資訊欄）。
  const [drag, setDrag] = useState<number | null>(null);
  const ref = useRef<React.ElementRef<typeof View> | null>(null);
  useEffect(() => {
    // 網頁：這塊區域的觸控不交給瀏覽器捲動（不然拖曳會變成往上滑換下一支）。
    const el = ref.current as unknown as HTMLElement | null;
    if (Platform.OS === "web" && el?.style) el.style.touchAction = "none";
  }, []);
  const at = (x: number) => Math.max(0, Math.min(len, (x / Math.max(1, width)) * len));
  const shown = drag ?? sec;
  const pct = `${Math.round((shown / len) * 1000) / 10}%` as const;
  const bar = drag !== null ? 10 : 6;
  return (
    <View
      ref={ref}
      accessibilityRole="adjustable"
      accessibilityLabel={`時間軸，${Math.floor(shown)} 秒`}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => {
        onScrub(true);
        setDrag(at(e.nativeEvent.pageX));
      }}
      onResponderMove={(e) => setDrag(at(e.nativeEvent.pageX))}
      onResponderRelease={(e) => {
        onSeek(at(e.nativeEvent.pageX));
        setDrag(null);
        onScrub(false);
      }}
      onResponderTerminate={() => {
        setDrag(null);
        onScrub(false);
      }}
      style={[styles.scrub, { right: undefined, width }]}
    >
      {drag !== null ? <Text style={[styles.scrubTime, { left: Math.max(8, Math.min(width - 60, (shown / len) * width - 26)) }]}>{`${Math.floor(shown)} 秒`}</Text> : null}
      <View pointerEvents="none" style={[styles.progTrack, { height: bar }]}>
        <View style={[styles.progBar, { height: bar, width: pct }]} />
      </View>
      {drag !== null ? <View pointerEvents="none" style={[styles.knob, { left: pct }]} /> : null}
    </View>
  );
}

/** 直式影片時下方資訊卡離底部多高（杜杜龍 2026-12-22：再往上移，下面是置中的「看完整版＋剩餘秒數」）。 */
const INFO_BOTTOM = 102; // 留出「誰說讚」那一行（固定在看完整版正上方）
/** 蓋住 YouTube 中央暫停圖示的黑色圓鈕大小（比 YouTube 的圖示大一圈才蓋得住）。 */
/** 右側按鈕欄離底部多高。 */
const SIDE_BOTTOM = 72;
/**
 * 影片框位置（杜杜龍 2026-12-22）：直式影片＝滿版；橫式影片寬度撐滿、中心放在可視高度約 35% 處（上緣至少留 8%），
 * 下方留給資訊卡。YouTube 的播放器上下各多出 pad 點由框裁掉（YouTube 自己的標題列、頻道頭像、標誌、連結鈕都在那裡）。
 */
/** 封面框：在 w×h 的影片框裡，照影片比例 ratio 置中放到最大（和影片本身 contain 的位置一樣，封面換成影片時不跳動）。 */
function fitBox(w: number, h: number, ratio: number) {
  if (!w || !h || !ratio) return StyleSheet.absoluteFill;
  const bw = Math.min(w, h * ratio);
  const bh = bw / ratio;
  return { position: "absolute" as const, left: Math.round((w - bw) / 2), top: Math.round((h - bh) / 2), width: Math.round(bw), height: Math.round(bh) };
}

/**
 * 「點一下播放」要直接點到 YouTube 才算數（iPhone 低耗電模式）：點擊層在影片正中央留一個洞，四周照常（點了也會再叫它播一次）。
 */
const HOLE = 180;
function aroundHole(w: number, h: number, cy: number) {
  const l = Math.max(0, Math.round((w - HOLE) / 2));
  const t = Math.max(0, Math.round(cy - HOLE / 2));
  return [
    { left: 0, right: 0, top: 0, height: t },
    { left: 0, right: 0, top: t + HOLE, height: Math.max(0, h - t - HOLE) },
    { left: 0, width: l, top: t, height: HOLE },
    { right: 0, width: l, top: t, height: HOLE },
  ];
}

/** 留言面板開著時的影片小卡（照 IG）：畫面上方置中、高度約 40%、照原比例、圓角。 */
function compactBox(w: number, h: number, topPad: number, ratio: number) {
  const maxH = Math.round(h * 0.4);
  const maxW = Math.max(1, w - 120); // 右邊留一條給「讚」（照 IG：愛心＋數字在小卡右側）
  let vh = maxH;
  let vw = Math.round(vh * ratio);
  if (vw > maxW) ((vw = maxW), (vh = Math.round(vw / ratio)));
  const top = topPad + 8;
  return { wide: false, top, h: vh, pad: Math.round(Math.max(40, vh * 0.3)), box: { position: "absolute" as const, top, left: Math.round((w - vw) / 2), width: vw, height: vh, borderRadius: 16 } };
}

/** 橫拿手機（畫面寬比高大很多）時右邊資訊欄的寬度；0＝不分左右（杜杜龍 2026-12-22：橫式時影片放左邊、其他資訊都放右邊）。 */
function splitPanelW(w: number, h: number): number {
  return w >= 560 && w > h * 1.3 ? Math.min(400, Math.max(280, Math.round(w * 0.36))) : 0;
}

function stageBox(w: number, h: number, topPad: number, ratio: number) {
  const avail = Math.max(1, h - topPad);
  // 橫拿手機：影片在左邊的區域裡照原比例放到最大、置中；右邊一整欄放資訊與按鈕。
  const split = splitPanelW(w, h);
  if (split) {
    const aw = w - split;
    const vw = Math.round(Math.min(aw, h * ratio));
    const vh = Math.round(vw / ratio);
    const top = Math.round((h - vh) / 2);
    return { wide: true, split, top, w: vw, h: vh, pad: Math.max(72, Math.round(vh * 0.35)), box: { position: "absolute" as const, left: Math.round((aw - vw) / 2), top, width: vw, height: vh } };
  }
  // 直式：影片框＝整個畫面，影片依原始比例完整顯示（不裁切），資訊疊在影片上（杜杜龍 2026-12-22 第 21 項）。
  if (!w || ratio < 1) return { wide: false, split: 0, top: 0, w, h, pad: 72, box: { position: "absolute" as const, left: 0, right: 0, top: 0, bottom: 0 } };
  const vh = Math.round(Math.min(w / ratio, avail * 0.5));
  const top = Math.round(Math.max(topPad + avail * 0.08, topPad + avail * 0.35 - vh / 2));
  return { wide: true, split: 0, top, w, h: vh, pad: Math.max(72, Math.round(vh * 0.35)), box: { position: "absolute" as const, left: 0, right: 0, top, height: vh } };
}
/**
 * YouTube 自己的暫停圖示停留多久（從開始播放算起；杜杜龍 2026-12-22 用手機錄影比對）：手機（觸控）約 4 秒才淡掉，
 * 電腦（滑鼠）約 1.5 秒。中央圓鈕 CenterRound 要和它同時消失。
 */
const YT_ICON_MS = Platform.OS === "web" && typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches ? 4000 : 1500;
const shadow = {
  textShadowColor: "rgba(0,0,0,0.6)",
  textShadowRadius: 4,
  textShadowOffset: { width: 0, height: 1 },
};
/** 網頁版每一頁都是「必停點」：瀏覽器不會因為滑太大力越過它（手機 App 不需要，用 disableIntervalMomentum）。 */
const WEB_SNAP_ONE = (Platform.OS === "web" ? { scrollSnapAlign: "start", scrollSnapStop: "always" } : null) as object | null;

// 第一支是 Mux：播放程式（hls.js）現在就開始下載，不等畫面畫好。
if (BOOT_HOME && readSnap(BOOT_SUB)?.items[0]?.media === "mux") warmMux();

const styles = StyleSheet.create({
  // 左上角 logo 和下方課程頭像一樣大、左邊切齊（杜杜龍 2026-12-22）。
  brand: { position: "absolute", left: space.md, zIndex: 5 },
  root: { flex: 1, backgroundColor: "#000" },
  talk: { zIndex: 20, backgroundColor: "#1F2125", borderTopLeftRadius: 22, borderTopRightRadius: 22, overflow: "hidden" },
  talkHandle: { height: 30, alignItems: "center", justifyContent: "center" },
  talkBar: { width: 40, height: 4, borderRadius: 2, backgroundColor: "#6B6E73" },
  soundWrap: { position: "absolute", left: 0, right: 0, top: "10%", alignItems: "center", zIndex: 6 },
  soundPill: { flexDirection: "row", alignItems: "center", gap: 8, height: 48, paddingHorizontal: 20, borderRadius: 24, backgroundColor: "rgba(0,0,0,0.6)", borderWidth: 1, borderColor: "rgba(255,255,255,0.35)" },
  soundText: { color: WHITE, fontSize: 17, lineHeight: 22, fontWeight: "800" },
  sideCol: {
    // 右邊按鈕的陰影：亮色畫面上也看得到圖示和數字（2026-12-22 一點點；2026-12-23 白色封面看不清楚，加深並墊 SideShade）。
    ...(Platform.OS === "web" ? ({ filter: "drop-shadow(0 1px 3px rgba(0,0,0,0.75))" } as object) : { shadowColor: "#000", shadowOpacity: 0.4, shadowRadius: 2, shadowOffset: { width: 0, height: 1 } }),
    position: "absolute",
    right: 6,
    bottom: SIDE_BOTTOM,
    zIndex: 5,
    alignItems: "center",
    gap: 10,
  },
  side: {
    minWidth: 48,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  sideCount: {
    color: WHITE,
    fontSize: 13,
    lineHeight: 16,
    fontWeight: "700",
    ...shadow,
  },
  info: {
    position: "absolute",
    left: space.md,
    right: 72,
    bottom: INFO_BOTTOM,
    zIndex: 5,
    gap: 8,
  },
  // 直式影片：資訊疊在畫面上，影片自己的字幕常常就在這個位置 → 墊一塊深底，兩種字不會疊在一起（杜杜龍 2026-12-23）。
  infoOver: { left: space.md - 8, right: 64, padding: 8, borderRadius: 12, backgroundColor: "rgba(0,0,0,0.66)" },
  ccWrap: {
    position: "absolute",
    left: space.md,
    right: 72,
    alignItems: "center",
    zIndex: 4,
  },
  // 橫拿手機的右邊資訊欄（杜杜龍 2026-12-22）。
  panel: { position: "absolute", right: 0, top: 0, bottom: 0, paddingTop: 12, paddingBottom: 8, paddingHorizontal: 12, zIndex: 5 },
  infoSplit: { gap: 6 },
  fullSplit: { marginTop: 10, alignItems: "flex-start" },
  likersSplit: { alignItems: "flex-start" },
  sideRow: {
    ...(Platform.OS === "web" ? ({ filter: "drop-shadow(0 1px 2px rgba(0,0,0,0.45))" } as object) : null),
    position: "absolute",
    left: 6,
    right: 6,
    bottom: 6,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
  },
  ccIn: { position: "absolute", left: space.md, right: space.md, bottom: 8, alignItems: "center" },
  stage: { overflow: "hidden", zIndex: 0 },
  miniMute: { position: "absolute", width: 40, height: 40, zIndex: 7 },
  miniLike: { position: "absolute", right: 6, zIndex: 6 },
  miniMuteIn: { width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(60,60,60,0.85)", alignItems: "center", justifyContent: "center" },
  over: { zIndex: 4 },
  fullRow: { position: "absolute", left: 0, right: 0, bottom: 22, alignItems: "center", zIndex: 5 },
  // 只有「誰說讚」限寬（避開右邊按鈕）；「看完整版」不受影響，永遠一行（杜杜龍 2026-12-22）。
  likersWrap: { alignSelf: "stretch", paddingHorizontal: 76, alignItems: "center" },
  fullSep: { width: 1, height: 16, marginHorizontal: 6, backgroundColor: "rgba(255,255,255,0.45)" },
  scrub: { position: "absolute", left: 0, right: 0, bottom: 0, height: 32, justifyContent: "flex-end", zIndex: 6 },
  scrubTime: { position: "absolute", bottom: 18, width: 52, textAlign: "center", color: WHITE, fontSize: 14, lineHeight: 18, fontWeight: "800", fontVariant: ["tabular-nums"], ...shadow },
  knob: { position: "absolute", bottom: -4, marginLeft: -9, width: 18, height: 18, borderRadius: 9, backgroundColor: WHITE },
  avatar: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.6)",
    backgroundColor: "#222",
    alignItems: "center",
    justifyContent: "center",
  },
  name: {
    color: WHITE,
    fontSize: 15,
    lineHeight: 19,
    fontWeight: "700",
    letterSpacing: 0, // 字距用預設、不加寬（杜杜龍 2026-12-22）
    ...shadow,
  },
  course: { color: DIM, fontSize: 12, lineHeight: 16, letterSpacing: 0, ...shadow },
  subBtn: {
    height: 30,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.75)",
    alignItems: "center",
    justifyContent: "center",
  },
  subOn: {
    backgroundColor: "rgba(255,255,255,0.18)",
    borderColor: "rgba(255,255,255,0.35)",
  },
  subText: { color: WHITE, fontSize: 14, lineHeight: 18, fontWeight: "700" },
  caption: { color: WHITE, fontSize: 14, lineHeight: 19, ...shadow },
  likers: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, maxWidth: "100%", marginBottom: 8 },
  likerFace: { width: 18, height: 18, borderRadius: 9, overflow: "hidden", borderWidth: 1.5, borderColor: "#000", backgroundColor: "#555", alignItems: "center", justifyContent: "center" },
  likerInit: { color: WHITE, fontSize: 10, fontWeight: "700" },
  likersText: { color: WHITE, fontSize: 13, lineHeight: 17, flexShrink: 1, ...shadow },
  fullBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.2)",
  },
  fullText: { color: WHITE, fontSize: 15, lineHeight: 19, fontWeight: "700" },
  lockWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space.xl,
  },
  lockBox: {
    alignItems: "center",
    gap: space.sm,
    backgroundColor: "rgba(0,0,0,0.55)",
    borderRadius: 16,
    padding: space.lg,
  },
  lockText: { color: WHITE, fontSize: 15, lineHeight: 21, textAlign: "center" },
  lockBtn: {
    height: 44,
    paddingHorizontal: 20,
    borderRadius: 22,
    backgroundColor: "#0C603C",
    alignItems: "center",
    justifyContent: "center",
  },
  lockBtnText: {
    color: WHITE,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: "800",
  },
  emptyWrap: { flex: 1, justifyContent: "center", padding: 16 },
  badLink: { ...StyleSheet.absoluteFill, zIndex: 30, alignItems: "center", justifyContent: "center", gap: 12, padding: 24, backgroundColor: "#000000" },
  badLinkTitle: { color: WHITE, fontSize: 20, fontWeight: "700", textAlign: "center" },
  badLinkSub: { color: DIM, fontSize: 16, textAlign: "center" },
  badLinkBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 48, marginTop: 12, paddingHorizontal: 24, borderRadius: 999, backgroundColor: WHITE },
  badLinkBtnText: { color: "#000000", fontSize: 18, fontWeight: "700" },
  flashWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  wait: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: "rgba(255,255,255,0.85)",
    alignItems: "center",
    justifyContent: "center",
  },
  left: {
    color: WHITE,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
    ...shadow,
  },
  progTrack: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 6,
    backgroundColor: "rgba(255,255,255,0.28)",
  },
  progBar: { height: 6, backgroundColor: WHITE },
});

/**
 * 短影音的留言面板（杜杜龍 2026-12-22 第 25、28 項，照 IG 錄影）：
 * - 打開：面板從下往上滑出，影片同時連續縮成上方圓角小卡（t 從 0 到 1），影片繼續播；主選單收起，最下面只剩 emoji 列＋輸入列。
 * - 收起：按住頂部小橫條往下拉，或留言清單已捲到最頂端時再往下拉 → 面板跟著手指、影片小卡同步放大；
 *   鬆手時拉超過約 1/3 或往下甩得夠快＝收起，不夠＝彈回。點上方影片小卡、返回鍵／返回手勢也是收起。
 * - 拖曳面板時短影音不會上下換支（外面的清單在面板開著時不能捲）。
 * 動畫用 RN 內建 Animated（專案沒有 reanimated／gesture-handler，不為這一個面板多載入一大包）；手勢用 PanResponder（和 BottomSheet 同一套做法）。
 */
function TalkPanel({ it, t, top, onClose, onCount }: { it: ReelItem; t: Animated.Value; top: number; onClose: (fromT?: number) => void; onCount: (n: number) => void }) {
  const close = useCallback(() => onClose(), [onClose]);
  useBackToClose(close);
  const area = useVisibleArea();
  const [panelH, setPanelH] = useState(0);
  const hRef = useRef(1);
  hRef.current = Math.max(1, panelH);
  const atTop = useRef(true);
  const focusedRef = useRef(true);
  useEffect(() => {
    hideNavBar(true);
    return () => hideNavBar(false);
  }, []);
  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      hideNavBar(true);
      return () => {
        focusedRef.current = false;
        hideNavBar(false);
      };
    }, []),
  );
  const pan = useMemo(() => {
    const move = (dy: number) => t.setValue(Math.max(0, Math.min(1, 1 - dy / hRef.current)));
    const end = (dy: number, vy: number) => {
      if (dy > hRef.current / 3 || vy > 0.8) onClose(Math.max(0, 1 - dy / hRef.current));
      else Animated.spring(t, { toValue: 1, useNativeDriver: false, bounciness: 4, speed: 16 }).start();
    };
    return {
      handle: PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => t.stopAnimation(),
        onPanResponderMove: (_, g) => move(g.dy),
        onPanResponderRelease: (_, g) => (Math.abs(g.dy) < 4 && Math.abs(g.dx) < 4 ? undefined : end(g.dy, g.vy)),
        onPanResponderTerminate: (_, g) => end(g.dy, g.vy),
      }),
      // 留言清單：只有已經捲在最頂端、而且是往下拉，才交給面板（其他時候照常捲清單）。
      list: PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) => atTop.current && g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx) * 1.5,
        onPanResponderGrant: () => t.stopAnimation(),
        onPanResponderMove: (_, g) => move(g.dy),
        onPanResponderRelease: (_, g) => end(g.dy, g.vy),
        onPanResponderTerminationRequest: () => false,
        onPanResponderTerminate: (_, g) => end(g.dy, g.vy),
      }),
    };
  }, [t, onClose]);
  const handleRef = useRef<React.ElementRef<typeof View> | null>(null);
  useEffect(() => {
    // 網頁：小橫條這一塊的觸控不交給瀏覽器捲動，拖曳才跟手。
    const el = handleRef.current as unknown as HTMLElement | null;
    if (Platform.OS === "web" && el?.style) el.style.touchAction = "none";
  }, []);
  const box = area ? ({ position: Platform.OS === "web" ? "fixed" : "absolute", top: area.top, height: area.height, left: 0, right: 0 } as object) : { position: "absolute" as const, top, left: 0, right: 0, bottom: 0 };
  const slide = area ? null : { transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [Math.max(panelH, 600), 0] }) }] };
  return (
    <Animated.View {...NO_PULL} style={[styles.talk, box, slide]} onLayout={(e) => !area && setPanelH(Math.round(e.nativeEvent.layout.height))}>
      <View ref={handleRef} {...pan.handle.panHandlers} accessibilityRole="button" accessibilityLabel="收起留言（往下拉或點一下影片）" style={styles.talkHandle}>
        <View style={styles.talkBar} />
      </View>
      <View style={{ flex: 1 }} {...pan.list.panHandlers}>
        <CommentBoard courseId={it.courseId} lessonId={it.id} playing={{ id: it.id, title: it.title, at: reelSec(it.id) }} variant="ig" target={it.seriesTitle || it.courseTitle} onCount={onCount} onAtTop={(v) => (atTop.current = v)} />
      </View>
    </Animated.View>
  );
}

/** 分享網址的「課程網址/教材永久編號」→ 教材 id（課程網址和課程頁同一套：/short-links/縮寫/名稱、/course-no/流水號）。找不到回空字串。 */
async function reelIdOfPath(rp: string): Promise<string> {
  const segs = rp.split("/").filter(Boolean);
  const no = Number(segs[2]);
  if (segs.length !== 3 || !Number.isInteger(no) || no <= 0) return "";
  const enc = (x: string) => encodeURIComponent(x);
  const course =
    segs[0] === "course"
      ? /^\d+$/.test(segs[1]!)
        ? await api<{ courseId: string }>("GET", `/course-no/${enc(segs[1]!)}`).then((r) => r.courseId).catch(() => "")
        : segs[1]!
      : await api<{ courseId?: string }>("GET", `/short-links/${enc(segs[0]!)}/${enc(segs[1]!)}`).then((r) => r.courseId ?? "").catch(() => "");
  if (!course) return "";
  return api<{ id: string }>("GET", `/reels/by-no?course=${enc(course)}&no=${no}`).then((r) => r.id).catch(() => "");
}

const CC_PREF = "reels_cc_on";
function readCcPref(): boolean {
  try {
    return globalThis.localStorage?.getItem(CC_PREF) !== "0";
  } catch {
    return true;
  }
}
function writeCcPref(on: boolean): void {
  try {
    globalThis.localStorage?.setItem(CC_PREF, on ? "1" : "0");
  } catch {
    // 不能存（無痕模式等）：這次照樣有效，只是下次打開回到預設
  }
}

/**
 * 誰說讚（杜杜龍 2026-12-22 仿 IG）：說明下方一排「超迷你重疊頭像＋名字說讚」。不寫讚數（右邊讚鈕下方已經有）。
 * 1 位：「A 說讚」；剛好 2 位：「A 和 B 說讚」；更多（含訪客的讚）：「A 和其他人說讚」。沒有會員按讚就不顯示。
 */
function LikersLine({ likers, likes }: { likers: ReelLiker[]; likes: number }) {
  if (!likers.length) return null;
  const first = likers[0]!.name;
  const text = likes <= 1 ? `${first} 說讚` : likes === 2 && likers.length === 2 ? `${first} 和 ${likers[1]!.name} 說讚` : `${first} 和其他人說讚`;
  return (
    <View accessibilityLabel={text} style={styles.likers}>
      <View style={{ flexDirection: "row" }}>
        {likers.map((l, i) => (
          <View key={i} style={[styles.likerFace, i ? { marginLeft: -6 } : null, { zIndex: 3 - i }]}>
            {l.avatar ? <Image source={{ uri: l.avatar }} resizeMode="cover" style={StyleSheet.absoluteFill} /> : <Text style={styles.likerInit}>{l.name.slice(0, 1)}</Text>}
          </View>
        ))}
      </View>
      <Text numberOfLines={1} style={styles.likersText}>
        {/* 名字加粗（同 IG）。 */}
        <Text style={{ fontWeight: "700" }}>{first}</Text>
        {likes <= 1 ? " 說讚" : likes === 2 && likers.length === 2 ? (
          <>
            {" 和 "}
            <Text style={{ fontWeight: "700" }}>{likers[1]!.name}</Text>
            {" 說讚"}
          </>
        ) : (
          " 和其他人說讚"
        )}
      </Text>
    </View>
  );
}

/**
 * 短影音畫面的零件，給「影片來源測試」的短影音試播用（features/source-lab/reel-lab.tsx），同一份畫面不可另做。
 * 一律經由首頁路由 app/(tabs)/index.tsx 拿（那裡轉出），不可在別的頁面直接 import 這個檔：
 * 被兩個頁面共用的程式會被打包工具搬進「每個人都要下載的共用程式檔」，開站先行小程式（reel0.js）也會找不到短影音頁，部署會停下來。
 */
export const reelKit = { ReelPage, Shade, WaitBug, soundBlocked, warmMux, useOneWheel, WARM, KEEP_BEHIND, WEB_SNAP_ONE };
export type ReelKit = typeof reelKit;
