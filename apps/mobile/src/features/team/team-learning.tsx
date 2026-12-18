import { MemberAvatar } from "@/features/avatar/member-avatar";
import { ChannelBlock } from "@/features/people/person-card";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, Image as RNImage, Modal, PanResponder, Platform, Pressable, StyleSheet, View, type GestureResponderEvent } from "react-native";
import { router } from "expo-router";
import Svg, { Circle, Path } from "react-native-svg";
import { api, LOCKER_NAME, resolveUrl, type AssistMe, type TeamLearning, type TeamLearningRow } from "@/api/client";
import { centerTitle } from "@/features/format";
import { StaticRankBadge } from "@/features/rank-badge";
import { useBackToClose } from "@/lib/back-close";
import { enterFullscreen, exitFullscreen } from "@/lib/fullscreen";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Button, EmptyState, Icon, LoadingLadybug, NoticeBox } from "@/ui";
import { AmwayIcon } from "@/ui/brand-icons";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { AlbumSearchBar } from "@/features/courses/album-search";
import { AV, AV_TOP, CELL_H, CELL_W, FOLD_H, FOLD_TOP, TEXT_TOP, buildTree, count, layout, pathTo, topRole, type Placed, type TreeNode } from "./team-tree";

/**
 * 我的團隊（杜杜龍 2026-12-12 改成「組織圖」，取代原本的清單看板；同日第二版加頭像、獎章、安麗公司、縮放分段）：
 * 每位夥伴一格（頭像＋名字…），用直角線連出上下線關係；所有人共同的上線是「安麗公司」。預設全部展開，可以拖曳、放大縮小、收起某一位的下線。
 * 點頭像看那位夥伴：獎銜徽章、全部職務、會員基本資料、學習中／已完成／上台／留言的數量，以及個人頁、檔案庫（Line儲存櫃）入口。
 * 名單與「誰看得到誰」由會員中心判斷（協助窗口負責的會員＋白金以上自己的團隊）；名單只在這個畫面，不保存。
 */
/** 沒有權限看團隊時的說明（「我」頁的格子與這裡共用）。 */
export const TEAM_LOCK_REASON = "獎銜白金以上的領導人會自動看到自己的團隊（夥伴的上手白金、上手鑽石或會後會小組白金領導人填的是你）；中心審核員與被指定的協助窗口會看到自己負責的會員。你目前不在這些身分裡，所以還不能使用。";
const MAX_S = 2.4;
/**
 * 縮放分段（杜杜龍 2026-12-12）：放大到 DETAIL_S 以上＝頭像右上角加獎章、名字下面加中心與最高職務；
 * 縮小到 OVER_S 以下（字太小）＝獎章圖取代頭像、名字特別放大；中間＝頭像＋名字＋獎銜。位置不變，只換格子裡的內容。
 */
const DETAIL_S = 0.9;
const OVER_S = 0.6;
const levelOf = (s: number): Level => (s >= DETAIL_S ? 2 : s >= OVER_S ? 1 : 0);
type Level = 0 | 1 | 2;
type Pt = { x: number; y: number };
type Touch = { pageX: number; pageY: number };
const dist = (a: Touch, b: Touch) => Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) || 1;
const mid = (a: Touch, b: Touch): Pt => ({ x: (a.pageX + b.pageX) / 2, y: (a.pageY + b.pageY) / 2 });
/** 圖裡的字不吃全站字體放大（圖會整張縮放，字級已照格子算好）。 */
const NO_SCALE = { dataSet: { noScale: "" } } as object;
/** 我的團隊整頁不觸發「按住下拉重新整理」（杜杜龍 2026-12-12：組織圖要上下拖曳；全螢幕的圖也一樣）。 */
const NO_PULL = { dataSet: { noPullRefresh: "" } } as object;

/**
 * 我的團隊整頁（`app/team.tsx`；杜杜龍 2026-12-12：從「我」頁按「我的團隊」另開一頁、保持上方工具列、組織圖沒有外框、整頁都是圖）。
 * 手勢：一指拖曳移動、兩指放大縮小（以兩指中間為中心，跟著手指同步、不重畫圈圈），點兩下空白處放大；網頁滑鼠滾輪＝移動、觸控板捏合／Ctrl＋滾輪＝縮放。
 * 拖曳超出邊界會越拉越緊（橡皮筋），放手自動彈回，圖不會被拖到看不見。
 * 一進來「我」在畫面正中央；右下角工具：全螢幕、全部收起／展開、看全圖（整張圖一定放得進畫面）、回到我、放大、縮小。
 */
export function TeamLearningBody() {
  const { c } = useTheme();
  const { member } = useSession();
  const me = useApi<AssistMe>("/assist/me");
  const [rows, setRows] = useState<TeamLearningRow[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [pick, setPick] = useState<TeamLearningRow | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [q, setQ] = useState("");
  const [flash, setFlash] = useState<string | null>(null);
  const [level, setLevel] = useState<Level>(2);
  const [full, setFull] = useState(false);
  const seq = useRef(0);

  const load = async () => {
    const id = ++seq.current;
    setError(null);
    try {
      // 兩種來源：協助窗口負責的會員＋白金以上自己的團隊；同一位會員只列一次。
      const sources = [me.data?.isHelper ? "assist" : "", me.data?.isLeader ? "team" : ""].filter(Boolean);
      let all: TeamLearningRow[] = [];
      const seen = new Set<string>();
      for (const src of sources) {
        const qs = new URLSearchParams(src === "team" ? { src: "team" } : {});
        let next: string | null = "";
        for (let i = 0; next !== null && i < 500; i++) {
          if (next) qs.set("cursor", next);
          const r: TeamLearning = await api<TeamLearning>("GET", `/assist/team-learning?${qs}`);
          if (id !== seq.current) return;
          all = [...all, ...r.members.filter((m) => !seen.has(m.memberId) && m.memberId !== member?.sub && (seen.add(m.memberId), true))];
          next = r.next;
          setRows(all);
          setMore(!!next || src !== sources[sources.length - 1]);
        }
      }
      if (!sources.length) setRows([]);
    } catch (e) {
      if (id === seq.current) setError((e as Error).message);
    } finally {
      if (id === seq.current) setMore(false);
    }
  };
  // 換人（檢視身份切到另一位、結束檢視）：先清掉前一位的組織圖與畫面狀態，再用新身份重抓（杜杜龍 2026-12-12 回報切到第二個人還看到第一個人的結果）。
  const viewSub = member?.sub;
  const shownSub = useRef(viewSub);
  if (shownSub.current !== viewSub) {
    shownSub.current = viewSub;
    seq.current++; // 前一位還沒抓完的結果作廢
    setRows(null);
    setMore(false);
    setError(null);
    setCollapsed(new Set());
    setPick(null);
    setQ("");
  }
  useEffect(() => {
    if (me.data?.isHelper || me.data?.isLeader) void load();
  }, [me.data?.isHelper, me.data?.isLeader, viewSub]); // eslint-disable-line react-hooks/exhaustive-deps

  // 我自己的上手白金、上手鑽石（會員中心資料）：畫在我的圈圈上面（杜杜龍 2026-12-12）。
  const prof = useApi<{ legalName?: string; fields?: Record<string, { value?: string } | undefined> }>(member && !member.demo ? "/me/central-profile" : null);
  // 只用「現在這位」的資料：在這頁切換檢視身份時，畫面會留著切換前本人的資料（杜杜龍 2026-12-12 回報 Grace 上面畫成杜杜龍的上手）；檢視身份讀不到他的上手，就直接接在安麗公司底下。
  const profData = member && !member.demo ? prof.data : undefined;
  const fv = (k: string) => profData?.fields?.[k]?.value ?? "";
  const myName = member?.legalName || member?.name || "我";
  const tree = useMemo(
    () =>
      buildTree(rows ?? [], {
        id: member?.sub ?? "",
        name: myName,
        rank: member?.rankLabel ?? "",
        uplinePlatinum: fv("upline_platinum"),
        uplineDiamond: fv("upline_diamond"),
        names: [member?.name ?? "", profData?.legalName ?? ""],
        avatar: member?.avatarUrl ?? null,
        badge: member?.rankBadge ? { url: member.rankBadge, art: member.rankBadgeArt ?? null } : undefined,
        center: member?.center ?? "",
        roles: member?.titles ?? [],
      }),
    [rows, member, profData], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // 排版：一層一列、直線放射（杜杜龍 2026-12-12：不用直角線與方陣，看全圖／全螢幕也一樣）。
  const lay = useMemo(() => layout(tree, collapsed), [tree, collapsed]);
  const meId = useMemo(() => lay.placed.find((p) => p.node.me)?.node.id ?? "", [lay]);
  /** 點我自己的頭像：用我的資料開同一張資料卡。 */
  const meRow = (): TeamLearningRow => ({ memberId: member?.sub ?? "", name: myName, avatarUrl: member?.avatarUrl ?? null, rankLabel: member?.rankLabel ?? "", rankBadge: member?.rankBadge ?? null, rankBadgeArt: member?.rankBadgeArt ?? null, roles: member?.titles ?? [], center: member?.center ?? "", uplinePlatinum: fv("upline_platinum"), uplineDiamond: fv("upline_diamond"), lessons: 0, courses: 0, recent: 0, last: null });

  // ---- 移動與縮放：位置（tx, ty）與倍數（s）放在動畫值裡，手指移動時直接改畫面、不重畫圈圈（才會絲滑）。 ----
  const tx = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(0)).current;
  const sc = useRef(new Animated.Value(1)).current;
  const cur = useRef({ x: 0, y: 0, s: 1 });
  const dims = useRef({ vw: 0, vh: 0, cw: 0, ch: 0 });
  dims.current = { vw: box.w, vh: box.h, cw: lay.width, ch: lay.height };
  const boxRef = useRef({ w: 0, h: 0 });
  const origin = useRef<Pt>({ x: 0, y: 0 }); // 圖框左上角在螢幕上的位置（兩指中心換算用）
  const viewRef = useRef<{ measureInWindow?: (cb: (x: number, y: number) => void) => void } | null>(null);
  /** 使用者動過畫面（拖曳、縮放、按工具）後，名單繼續讀進來時不再自動把「我」移回中間。 */
  const touched = useRef(false);
  const levelRef = useRef<Level>(2);
  const syncLevel = (s: number) => {
    const l = levelOf(s);
    if (l !== levelRef.current) (levelRef.current = l), setLevel(l);
  };
  /** 整張圖剛好放進畫面的倍數。 */
  const fitScale = () => {
    const { vw, vh, cw, ch } = dims.current;
    return vw && vh ? Math.min((vw - 24) / Math.max(cw, 1), (vh - 24) / Math.max(ch, 1)) : 1;
  };
  /** 最小倍數：0.3，或整張圖放進畫面需要的更小倍數（看全圖一定看得到全部，杜杜龍 2026-12-12）。 */
  const clampS = (v: number) => Math.max(Math.max(0.02, Math.min(0.3, fitScale())), Math.min(MAX_S, v));
  /**
   * 允許的位置範圍：圖的邊緣最多拉到畫面中線（任何一個人都能移到畫面中間，但整張圖永遠至少佔半個畫面，不會拖到看不見）。
   */
  const bounds = (s: number) => {
    const { vw, vh, cw, ch } = dims.current;
    return { x0: vw / 2 - cw * s, x1: vw / 2, y0: vh / 2 - ch * s, y1: vh / 2 };
  };
  /** 超出範圍的部分只跟著走三分之一（越拉越緊），放手再彈回。 */
  const rubber = (v: number, lo: number, hi: number) => (v < lo ? lo - (lo - v) / 3 : v > hi ? hi + (v - hi) / 3 : v);
  const show = (x: number, y: number, s: number) => {
    cur.current = { x, y, s };
    tx.setValue(x);
    ty.setValue(y);
    sc.setValue(s);
    syncLevel(s);
  };
  const animateTo = (x: number, y: number, s: number, ms = 220) => {
    const b = bounds(s);
    const nx = Math.max(b.x0, Math.min(b.x1, x));
    const ny = Math.max(b.y0, Math.min(b.y1, y));
    cur.current = { x: nx, y: ny, s };
    syncLevel(s);
    Animated.parallel([
      Animated.timing(tx, { toValue: nx, duration: ms, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
      Animated.timing(ty, { toValue: ny, duration: ms, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
      Animated.timing(sc, { toValue: s, duration: ms, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
    ]).start();
  };
  const settle = () => animateTo(cur.current.x, cur.current.y, clampS(cur.current.s), 260);
  /** 以畫面上的某一點（相對圖框）為中心縮放到 s。 */
  const zoomAt = (p: Pt, s1: number, animate: boolean) => {
    const { x, y, s } = cur.current;
    const s2 = clampS(s1);
    const nx = p.x - ((p.x - x) / s) * s2;
    const ny = p.y - ((p.y - y) / s) * s2;
    if (animate) animateTo(nx, ny, s2);
    else show(nx, ny, s2);
  };
  // 手勢起點：手指數量一變（第二根手指放上、拿起）就重新記起點，放大縮小與拖曳可以連續切換不跳動。
  const g = useRef({ n: 0, max: 0, start: { x: 0, y: 0, s: 1 }, p0: { x: 0, y: 0 } as Pt, d0: 1, anchor: { x: 0, y: 0 } as Pt });
  const lastTap = useRef({ t: 0, x: 0, y: 0 });
  const begin = (t: Touch[]) => {
    g.current.n = t.length;
    g.current.max = Math.max(g.current.max, t.length);
    g.current.start = { ...cur.current };
    if (t.length >= 2) {
      g.current.d0 = dist(t[0]!, t[1]!);
      const m = mid(t[0]!, t[1]!);
      g.current.p0 = m;
      // 兩指中心對到的「圖上的點」：縮放時這一點固定在兩指中間。
      g.current.anchor = { x: (m.x - origin.current.x - cur.current.x) / cur.current.s, y: (m.y - origin.current.y - cur.current.y) / cur.current.s };
    } else if (t[0]) g.current.p0 = { x: t[0].pageX, y: t[0].pageY };
  };
  const move = (t: Touch[]) => {
    if (t.length !== g.current.n) return begin(t);
    const st = g.current.start;
    if (t.length >= 2) {
      const s2 = clampS(st.s * (dist(t[0]!, t[1]!) / g.current.d0));
      const m = mid(t[0]!, t[1]!);
      const x = m.x - origin.current.x - g.current.anchor.x * s2;
      const y = m.y - origin.current.y - g.current.anchor.y * s2;
      const b = bounds(s2);
      show(rubber(x, b.x0, b.x1), rubber(y, b.y0, b.y1), s2);
    } else if (t[0]) {
      const b = bounds(st.s);
      show(rubber(st.x + t[0].pageX - g.current.p0.x, b.x0, b.x1), rubber(st.y + t[0].pageY - g.current.p0.y, b.y0, b.y1), st.s);
    }
  };
  const touchesOf = (e: GestureResponderEvent): Touch[] => {
    const t = (e.nativeEvent.touches ?? []) as unknown as Touch[];
    return t.length ? Array.from(t) : [{ pageX: e.nativeEvent.pageX, pageY: e.nativeEvent.pageY }];
  };
  /** 放手：沒有移動的一指輕點＝點一下；0.32 秒內在附近再點一下＝放大（已經很大就回到 1 倍）。 */
  const release = (gs: { dx: number; dy: number; x0: number; y0: number }) => {
    const tap = g.current.max <= 1 && Math.abs(gs.dx) + Math.abs(gs.dy) < 6;
    g.current.max = 0;
    if (!tap) return settle();
    const now = Date.now();
    const lt = lastTap.current;
    if (now - lt.t < 320 && Math.hypot(gs.x0 - lt.x, gs.y0 - lt.y) < 40) {
      lastTap.current = { t: 0, x: 0, y: 0 };
      const s = cur.current.s;
      return zoomAt({ x: gs.x0 - origin.current.x, y: gs.y0 - origin.current.y }, s < 0.95 ? 1 : s < 1.9 ? 2 : 1, true);
    }
    lastTap.current = { t: now, x: gs.x0, y: gs.y0 };
    settle();
  };
  const fns = useRef({ begin, move, release, settle });
  fns.current = { begin, move, release, settle };
  const responder = useRef(
    PanResponder.create({
      // 空白處一按就接手（點兩下放大要用）；按在頭像或按鈕上時由它們處理，兩根手指或拖曳超過 6 才搶過來。
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: (e) => (e.nativeEvent.touches?.length ?? 0) >= 2,
      onMoveShouldSetPanResponderCapture: (e, gs) => (e.nativeEvent.touches?.length ?? 0) >= 2 || Math.abs(gs.dx) + Math.abs(gs.dy) > 6,
      onMoveShouldSetPanResponder: (_e, gs) => Math.abs(gs.dx) + Math.abs(gs.dy) > 6,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => ((touched.current = true), (g.current.max = 0), fns.current.begin(touchesOf(e))),
      onPanResponderMove: (e) => fns.current.move(touchesOf(e)),
      onPanResponderRelease: (_e, gs) => fns.current.release(gs),
      onPanResponderTerminate: () => fns.current.settle(),
    }),
  ).current;
  const measureOrigin = () => viewRef.current?.measureInWindow?.((x, y) => (origin.current = { x, y }));
  // 畫面大小變了（進出全螢幕、轉手機）：原本在畫面中間的那一點仍留在中間。
  const onBox = (w: number, h: number) => {
    const ob = boxRef.current;
    if (ob.w && (ob.w !== w || ob.h !== h)) show(cur.current.x + (w - ob.w) / 2, cur.current.y + (h - ob.h) / 2, cur.current.s);
    boxRef.current = { w, h };
    setBox({ w, h });
    measureOrigin();
  };
  // 網頁：滑鼠滾輪＝移動；觸控板捏合（瀏覽器送 Ctrl＋滾輪）或按住 Ctrl 滾＝以游標為中心縮放。
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const el = viewRef.current as unknown as HTMLElement | null;
    if (!el?.addEventListener) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      touched.current = true;
      const r = el.getBoundingClientRect();
      if (e.ctrlKey) zoomAt({ x: e.clientX - r.left, y: e.clientY - r.top }, cur.current.s * Math.exp(-e.deltaY / 200), false);
      else {
        const b = bounds(cur.current.s);
        show(rubber(cur.current.x - e.deltaX, b.x0, b.x1), rubber(cur.current.y - e.deltaY, b.y0, b.y1), cur.current.s);
      }
      clearTimeout(timer);
      timer = setTimeout(() => fns.current.settle(), 160);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => (el.removeEventListener("wheel", onWheel), clearTimeout(timer));
  }, [box.w > 0, full]); // eslint-disable-line react-hooks/exhaustive-deps

  /** 把某個人移到畫面正中間。 */
  const centerOn = (id: string, s: number, animate: boolean) => {
    const p = lay.placed.find((x) => x.node.id === id);
    if (!p || !box.w) return;
    const x = box.w / 2 - p.x * s;
    const y = box.h / 2 - p.y * s;
    if (animate) animateTo(x, y, s, 320);
    else show(x, y, s);
  };
  const goMe = () => ((touched.current = true), centerOn(meId, Math.max(cur.current.s, 1), true));
  /** 看全圖：整張圖一定完整放進畫面（太大就縮到放得下為止，不再有 0.3 倍的下限）。 */
  const fitAll = () => {
    touched.current = true;
    const s = Math.min(1, fitScale());
    animateTo((box.w - lay.width * s) / 2, (box.h - lay.height * s) / 2, s, 320);
  };
  // 一開始（與名單讀進來後）把「我」放在畫面正中央（杜杜龍 2026-12-12）；使用者動過畫面就不再自動移。
  const centered = useRef("");
  useEffect(() => {
    const key = `${rows?.length ?? -1}:${profData ? 1 : 0}:${box.w}x${box.h}`;
    if (!box.w || !rows || !meId || touched.current || centered.current === key) return;
    centered.current = key;
    centerOn(meId, 1, false);
  }, [box.w, box.h, rows, lay, profData, meId]); // eslint-disable-line react-hooks/exhaustive-deps

  // 收起／展開某一位之後：那一位留在畫面上原來的位置（不會因為圖變大變小而跳走）。
  const anchor = useRef<{ id: string; sx: number; sy: number; center?: boolean } | null>(null);
  const keepPlace = (id: string) => {
    const p = lay.placed.find((x) => x.node.id === id);
    const { x, y, s } = cur.current;
    if (p) anchor.current = { id, sx: x + p.x * s, sy: y + p.y * s };
  };
  useLayoutEffect(() => {
    const a = anchor.current;
    if (!a) return;
    anchor.current = null;
    const p = lay.placed.find((x) => x.node.id === a.id);
    if (!p) return;
    const s = cur.current.s;
    if (a.center) return centerOn(a.id, Math.max(s, 1), true);
    show(a.sx - p.x * s, a.sy - p.y * s, s);
    settle();
  }, [lay]); // eslint-disable-line react-hooks/exhaustive-deps

  // 找夥伴：輸入名字，從名單裡挑出來；點了自動展開他上面收起的人、把他移到畫面中間並亮起來。
  const hits = useMemo(() => {
    const k = q.trim().toLowerCase();
    if (!k) return [];
    const out: TreeNode[] = [];
    const walk = (n: TreeNode) => {
      if (!n.company && n.name.toLowerCase().includes(k)) out.push(n);
      n.children.forEach(walk);
    };
    walk(tree);
    return out.slice(0, 8);
  }, [q, tree]);
  const jump = (id: string) => {
    touched.current = true;
    const path = pathTo(tree, id);
    setCollapsed((s0) => new Set([...s0].filter((x) => !path.includes(x))));
    setQ("");
    anchor.current = { id, sx: 0, sy: 0, center: true };
    if (!path.some((x) => collapsed.has(x))) centerOn(id, Math.max(cur.current.s, 1), true);
    setFlash(id);
    setTimeout(() => setFlash((f) => (f === id ? null : f)), 3000);
  };

  // 頭像與收起鈕的動作：用固定的函式傳下去，格子只在自己的資料、縮放分段改變時才重畫。
  const act = useRef({ open: (_n: TreeNode) => {}, toggle: (_id: string) => {} });
  act.current = {
    open: (n) => (n.me ? setPick(meRow()) : n.row ? setPick(n.row) : undefined),
    toggle: (id) => {
      touched.current = true;
      keepPlace(id);
      setCollapsed((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : new Set([...s, id])));
    },
  };
  const onOpen = useRef((n: TreeNode) => act.current.open(n)).current;
  const onToggle = useRef((id: string) => act.current.toggle(id)).current;

  if (me.loading && !me.data) return <LoadingLadybug />;
  if (!me.data?.isHelper && !me.data?.isLeader) return <EmptyState icon="lock-closed-outline" title="你目前沒有可以查看的夥伴" body={TEAM_LOCK_REASON} />;
  // 全部收起＝除了「安麗公司 → … → 我」這一路，其他有下線的人都收起（我的第一層下線照樣看得到）；有任何人收起時按下去＝全部展開。
  const anyCollapsed = collapsed.size > 0;
  const toggleAll = () => {
    touched.current = true;
    keepPlace(meId);
    if (anyCollapsed) return setCollapsed(new Set());
    const keep = new Set([...pathTo(tree, meId), meId]);
    const ids: string[] = [];
    const walk = (n: TreeNode) => (n.children.length && !keep.has(n.id) && ids.push(n.id), n.children.forEach(walk));
    walk(tree);
    setCollapsed(new Set(ids));
  };
  const toggleFull = () => {
    touched.current = true;
    if (full) return setFull(false);
    enterFullscreen();
    setFull(true);
  };
  const tool = (name: Parameters<typeof Icon>[0]["name"], label: string, on: () => void) => (
    <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} onPress={on} style={({ pressed }) => [styles.tool, { backgroundColor: pressed ? c.accentSoft : c.surface, borderColor: c.border }]}>
      <Icon name={name} size={20} color={c.accentText} />
      <AppText numberOfLines={1} style={{ fontSize: 10, lineHeight: 12, fontWeight: "700", color: c.accentText }}>{label}</AppText>
    </Pressable>
  );
  const center = (): Pt => ({ x: box.w / 2, y: box.h / 2 });
  const linePath = lay.segs.map(([x1, y1, x2, y2]) => `M${x1} ${y1}L${x2} ${y2}`).join("");
  const chart = (
    <View
      ref={viewRef as never}
      onLayout={(e) => onBox(Math.floor(e.nativeEvent.layout.width), Math.floor(e.nativeEvent.layout.height))}
      {...NO_PULL}
      style={[styles.view, { backgroundColor: c.background }, Platform.OS === "web" ? ({ touchAction: "none", cursor: "grab", userSelect: "none" } as object) : null]}
      {...responder.panHandlers}
    >
      {!rows ? <View style={styles.center}><LoadingLadybug /></View> : null}
      <Animated.View style={{ position: "absolute", left: 0, top: 0, width: lay.width, height: lay.height, transform: [{ translateX: tx }, { translateY: ty }, { scale: sc }], ...({ transformOrigin: "0 0" } as object) }}>
        <Svg width={lay.width} height={lay.height} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Path d={linePath} stroke={c.accent} strokeOpacity={0.55} strokeWidth={2} fill="none" />
        </Svg>
        {lay.placed.map((p) => (
          <Bubble key={p.node.id} p={p} level={level} lit={flash === p.node.id} onOpen={onOpen} onToggle={onToggle} />
        ))}
      </Animated.View>
      {/* 找夥伴的結果：疊在圖的最上面，點了跳過去。 */}
      {hits.length ? (
        <View style={[styles.hits, { backgroundColor: c.surface, borderColor: c.border }]}>
          {hits.map((n) => (
            <Pressable key={n.id} accessibilityRole="button" onPress={() => jump(n.id)} style={({ pressed }) => [styles.hit, { borderColor: c.border }, pressed && { backgroundColor: c.accentSoft }]}>
              <AppText style={{ flex: 1, fontWeight: "700" }} numberOfLines={1}>{n.name}</AppText>
              <AppText variant="caption" tone="muted" numberOfLines={1}>{[n.rank, n.center ? centerTitle(n.center) : ""].filter(Boolean).join("・")}</AppText>
            </Pressable>
          ))}
        </View>
      ) : q.trim() ? (
        <View style={[styles.hits, { backgroundColor: c.surface, borderColor: c.border, padding: space.md }]}>
          <AppText tone="muted">找不到「{q.trim()}」</AppText>
        </View>
      ) : null}
      <View style={styles.tools}>
        {tool(full ? "contract-outline" : "expand-outline", full ? "離開全螢幕" : "全螢幕", toggleFull)}
        {tool(anyCollapsed ? "chevron-expand-outline" : "chevron-collapse-outline", anyCollapsed ? "全部展開" : "全部收起", toggleAll)}
        {tool("scan-outline", "看全圖", fitAll)}
        {tool("locate-outline", "回到我", goMe)}
        {tool("add", "放大", () => ((touched.current = true), zoomAt(center(), cur.current.s * 1.4, true)))}
        {tool("remove", "縮小", () => ((touched.current = true), zoomAt(center(), cur.current.s / 1.4, true)))}
      </View>
    </View>
  );
  return (
    <View style={{ flex: 1 }} {...NO_PULL}>
      <View style={styles.top}>
        {error ? <NoticeBox tone="warning" text={error} /> : null}
        <AppText variant="callout" style={{ fontWeight: "800" }}>
          {rows ? `共 ${rows.length} 位夥伴` : "讀取中…"}
          {more ? "（還在讀取）" : ""}
        </AppText>
        <AlbumSearchBar q={q} setQ={setQ} noTag placeholder="找夥伴：輸入名字" />
      </View>
      {full ? (
        // 全螢幕（杜杜龍 2026-12-12「真正的全螢幕」）：蓋住上方工具列與底部選單，瀏覽器也收起網址列（iPhone 不支援的就鋪滿畫面）；上一頁＝離開全螢幕。
        <Modal visible animationType="none" onRequestClose={() => setFull(false)} statusBarTranslucent>
          <FullBack onClose={() => setFull(false)} />
          <View style={{ flex: 1, backgroundColor: c.background }}>{chart}</View>
          {pick ? <TeamMemberSheet row={pick} onClose={() => setPick(null)} /> : null}
        </Modal>
      ) : (
        chart
      )}
      {pick && !full ? <TeamMemberSheet row={pick} onClose={() => setPick(null)} /> : null}
    </View>
  );
}

/** 全螢幕開著時：瀏覽器／手機「上一頁」＝離開全螢幕；關掉時一併收起瀏覽器全螢幕。 */
function FullBack({ onClose }: { onClose: () => void }) {
  useBackToClose(onClose);
  useEffect(() => () => exitFullscreen(), []);
  return null;
}

/** 一行字，放不下就自動縮小（網頁不支援自動縮字，依字數估算：中日文 1 個字寬、英數約 0.58）。 */
const TEXT_W = CELL_W - 6;
const units = (t: string) => [...t].reduce((n, ch) => n + (/[⺀-鿿＀-￯]/.test(ch) ? 1 : 0.66), 0) || 1;
function Fit({ text, base, color, bold = false }: { text: string; base: number; color: string; bold?: boolean }) {
  if (!text) return null;
  const size = Math.max(4, Math.min(base, Math.floor((TEXT_W - 6) / units(text))));
  return (
    <AppText numberOfLines={1} ellipsizeMode="clip" {...NO_SCALE} style={{ width: TEXT_W, textAlign: "center", fontSize: size, lineHeight: Math.round(size * 1.25), fontWeight: bold ? "800" : "600", color }}>
      {text}
    </AppText>
  );
}

/** 統一的人頭代表圖（沒有頭像的人一律用這張，杜杜龍 2026-12-12）。 */
function PersonPlaceholder({ size, color, bg }: { size: number; color: string; bg: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Circle cx={32} cy={32} r={32} fill={bg} />
      <Circle cx={32} cy={25} r={11} fill={color} />
      <Path d="M12 56c2-11 10-17 20-17s18 6 20 17c-6 5-13 8-20 8s-14-3-20-8z" fill={color} />
    </Svg>
  );
}
/** 頭像：讀不到圖也換成人頭代表圖（不用 App 圖示）。 */
function Face({ uri, size, c, sub, name = "" }: { uri: string | null | undefined; size: number; c: ReturnType<typeof useTheme>["c"]; /** 全站統一頭像：有手動上傳的頭像庫就輪播。 */ sub?: string; name?: string }) {
  return <MemberAvatar sub={sub} size={size} name={name} fallback={<RegFace uri={uri} size={size} c={c} />} />;
}
function RegFace({ uri, size, c }: { uri: string | null | undefined; size: number; c: ReturnType<typeof useTheme>["c"] }) {
  const [bad, setBad] = useState(false);
  if (!uri || bad) return <PersonPlaceholder size={size} color="#B7C0BA" bg={c.surfaceMuted} />;
  return <RNImage source={{ uri: resolveUrl(uri) }} onError={() => setBad(true)} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.surfaceMuted }} accessibilityIgnoresInvertColors />;
}

/**
 * 一格：頭像（我＝粗綠框＋「我」、只有名字的人＝虛線框、不能點）、名字等文字、下面是收起／展開小按鈕（收起時顯示藏了幾位）。
 * level 2＝頭像右上角加獎章、名字＋中心＋最高職務；1＝頭像＋名字＋獎銜；0＝獎章圖取代頭像、名字特別大（字太小的時候）。
 */
/** 頭像右上角的獎章大小：寬＝頭像的一半。 */
const BADGE_W = AV / 2;
const BADGE_H = AV * 0.6;
const Bubble = memo(function Bubble({ p, level, lit, onOpen, onToggle }: { p: Placed; level: Level; /** 剛用「找夥伴」跳過來：亮橘色粗框 3 秒。 */ lit: boolean; onOpen: (n: TreeNode) => void; onToggle: (id: string) => void }) {
  const { c } = useTheme();
  const n = p.node;
  const nameOnly = !n.row && !n.me && !n.company;
  const kids = n.children.length;
  const badge = n.badge?.url ? n.badge : null;
  const asBadge = level === 0 && !!badge && !n.company;
  const ring = lit ? { borderColor: c.warning, borderWidth: 5 } : n.me ? { borderColor: c.accent, borderWidth: 4 } : n.company ? { borderColor: c.accent, borderWidth: 2 } : nameOnly ? { borderColor: c.textMuted, borderWidth: 2, borderStyle: "dashed" as const } : { borderColor: c.accent, borderWidth: 2 };
  const inner = AV - 2 * ring.borderWidth;
  const role = topRole(n.roles);
  const label = `${n.name}${n.rank ? `，${n.rank}` : ""}${role ? `，${role}` : ""}${kids ? `，下線 ${count(n)} 位` : ""}`;
  return (
    <View style={{ position: "absolute", left: p.x - CELL_W / 2, top: p.top, width: CELL_W, height: CELL_H }}>
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => onOpen(n)} disabled={nameOnly || !!n.company} style={{ position: "absolute", left: 0, top: 0, width: CELL_W, height: FOLD_TOP, alignItems: "center" }}>
        {asBadge ? (
          <View style={{ position: "absolute", top: AV_TOP - 8, height: AV + 16, width: CELL_W, alignItems: "center", justifyContent: "center" }}>
            <StaticRankBadge url={badge!.url!} art={badge!.art} width={46} maxHeight={AV + 14} label={n.rank} />
          </View>
        ) : (
          <View style={[styles.face, { top: AV_TOP, left: (CELL_W - AV) / 2, backgroundColor: n.company ? "#fff" : c.surface }, ring]}>
            {n.company ? <AmwayIcon size={38} color="#1d1d1b" noScale /> : <Face uri={n.avatar} size={inner} c={c} sub={n.id} name={n.name} />}
          </View>
        )}
        {level === 2 && badge && !asBadge ? (
          // 獎章疊在頭像右上角、一半壓在照片上（杜杜龍 2026-12-12）：獎章中心放在頭像圓周右上 45 度那一點。
          <View pointerEvents="none" style={{ position: "absolute", width: BADGE_W, height: BADGE_H, alignItems: "center", justifyContent: "center", left: CELL_W / 2 + AV * 0.354 - BADGE_W / 2, top: AV_TOP + AV / 2 - AV * 0.354 - BADGE_H / 2 }}>
            <StaticRankBadge url={badge.url!} art={badge.art} width={BADGE_W} maxHeight={BADGE_H} label={n.rank} />
          </View>
        ) : null}
        {n.me ? (
          <View pointerEvents="none" style={[styles.meTag, { backgroundColor: c.accent, left: CELL_W / 2 - AV / 2 - 6, top: AV_TOP - 6 }]}>
            <AppText {...NO_SCALE} style={{ fontSize: 11, lineHeight: 14, fontWeight: "800", color: c.textOnAccent }}>我</AppText>
          </View>
        ) : null}
        <View style={{ position: "absolute", top: TEXT_TOP, width: CELL_W, alignItems: "center" }}>
          {level === 0 ? (
            <Fit text={n.name} base={30} bold color={nameOnly ? c.textMuted : c.text} />
          ) : level === 1 ? (
            <>
              <Fit text={n.name} base={17} bold color={nameOnly ? c.textMuted : c.text} />
              <Fit text={n.rank} base={12} color={c.accentText} />
            </>
          ) : (
            <>
              <Fit text={n.name} base={15} bold color={nameOnly ? c.textMuted : c.text} />
              <Fit text={n.company ? "所有人的共同上線" : n.center ? centerTitle(n.center) : ""} base={11} color={c.textMuted} />
              <Fit text={role} base={11} bold color={c.accentText} />
            </>
          )}
        </View>
      </Pressable>
      {kids ? (
        <View pointerEvents="box-none" style={{ position: "absolute", left: 0, top: FOLD_TOP, width: CELL_W, alignItems: "center" }}>
          <Pressable accessibilityRole="button" accessibilityLabel={p.hidden ? `展開${n.name}的下線 ${p.hidden} 位` : `收起${n.name}的下線`} hitSlop={10} onPress={() => onToggle(n.id)} style={[styles.fold, { backgroundColor: p.hidden ? c.warning : c.accent }]}>
            <AppText {...NO_SCALE} style={{ fontSize: 12, lineHeight: 15, fontWeight: "800", color: "#fff" }}>{p.hidden ? `＋${p.hidden}` : "－"}</AppText>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
});

type PersonLite = { avatar: string | null; rank: { rankLabel: string; rankBadge: string | null; rankBadgeArt?: TeamLearningRow["rankBadgeArt"] } | null; title?: string; code?: string | null; lockerPath?: string | null; sharer: { lessons: unknown[] } | null; learner: { learning: unknown[]; completed: unknown[]; comments: unknown[] } | null };
/** 點圈圈：這位夥伴的資料卡（徽章、基本資料、各項總數、入口）。只顯示總數，不列清單；要看細節進個人頁。 */
function TeamMemberSheet({ row, onClose }: { row: TeamLearningRow; onClose: () => void }) {
  const { c } = useTheme();
  const { data, error } = useApi<PersonLite>(`/people?sub=${encodeURIComponent(row.memberId)}`);
  const avatar = data?.avatar || row.avatarUrl || "";
  const go = (path: string) => (onClose(), router.push(path as never));
  const info: [string, string][] = ([
    ["中心", row.center ? centerTitle(row.center) : ""],
    ["系統", row.system ?? ""],
    ["上手白金", row.uplinePlatinum],
    ["上手鑽石", row.uplineDiamond ?? ""],
    ["會後會小組", row.afterMeetingGroup ?? ""],
    ["加入", row.joinDate ? row.joinDate.slice(0, 4) + " 年" : ""],
    ["職稱", (row.jobTitle ?? []).join("、")],
    ["職務", (row.roles ?? []).join("、")],
  ] as [string, string][]).filter((x) => x[1]);
  const stat = (label: string, n: number | undefined) => (
    <View style={[styles.stat, { borderColor: c.border }]}>
      <AppText variant="headline" style={{ fontWeight: "800" }}>{n ?? "…"}</AppText>
      <AppText variant="caption" tone="muted">{label}</AppText>
    </View>
  );
  return (
    <BottomSheet onClose={onClose}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
        <Face uri={avatar} size={64} c={c} sub={row.memberId} name={row.name} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <AppText variant="headline" numberOfLines={1}>{row.name}</AppText>
          <AppText variant="callout" numberOfLines={1} style={{ color: c.accentText, fontWeight: "700" }}>{data?.rank?.rankLabel || row.rankLabel || "（未填獎銜）"}</AppText>
        </View>
        {data?.rank?.rankBadge || row.rankBadge ? <StaticRankBadge url={(data?.rank?.rankBadge || row.rankBadge)!} art={data?.rank?.rankBadge ? data.rank.rankBadgeArt : row.rankBadgeArt} label={data?.rank?.rankLabel || row.rankLabel} /> : null}
      </View>
      {/* 加好友＋訂閱＋訂閱數：全站共用同一份（杜杜龍 2026-12-18）。 */}
      <ChannelBlock sub={row.memberId} onLeave={onClose} />
      <SheetScroll>
        <View style={{ gap: space.md }}>
          <View style={{ flexDirection: "row", gap: space.sm }}>
            {stat("學習中", data?.learner?.learning.length ?? (data ? 0 : undefined))}
            {stat("已完成", data?.learner?.completed.length ?? (data ? 0 : undefined))}
            {stat("上台", data?.sharer?.lessons.length ?? (data ? 0 : undefined))}
            {stat("留言", data?.learner?.comments.length ?? (data ? 0 : undefined))}
          </View>
          {error && !data ? <NoticeBox tone="warning" text={error} /> : null}
          {info.length ? (
            <View style={[styles.infoBox, { borderColor: c.border }]}>
              <AppText variant="callout" style={{ fontWeight: "800" }}>會員基本資料</AppText>
              {info.map(([k, v]) => (
                <View key={k} style={{ flexDirection: "row", gap: space.sm }}>
                  <AppText tone="muted" style={{ width: 92 }}>{k}</AppText>
                  <AppText style={{ flex: 1 }}>{v}</AppText>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      </SheetScroll>
      <View style={{ flexDirection: "row", gap: space.sm }}>
        <View style={{ flex: 1 }}>
          <Button label="個人頁" icon="person-outline" onPress={() => go(`/people?sub=${encodeURIComponent(row.memberId)}`)} fullWidth />
        </View>
        {/* 沒有儲存櫃的人：按鈕保持顯示、灰色（不能用的功能不隱藏）。 */}
        <View style={{ flex: 1 }}>
          <Button variant="secondary" label={`檔案庫`} icon="file-tray-full-outline" disabled={!data?.lockerPath} onPress={() => go(`/${data!.lockerPath}`)} fullWidth />
        </View>
      </View>
      <AppText variant="caption" tone="muted" style={{ textAlign: "center" }}>上台記錄、留言與學習清單在「個人頁」；檔案庫＝他的{LOCKER_NAME}{data && !data.lockerPath ? "（他還沒有儲存櫃）" : ""}。</AppText>
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  // 組織圖沒有外框、和頁面同底色，整頁剩下的高度都是圖（杜杜龍 2026-12-12）。
  view: { flex: 1, overflow: "hidden" },
  top: { gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.xs },
  hits: { position: "absolute", left: space.lg, right: space.lg, top: 0, borderWidth: 1, borderRadius: radius.md, overflow: "hidden" },
  hit: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 48, paddingHorizontal: space.md, borderBottomWidth: StyleSheet.hairlineWidth },
  center: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, alignItems: "center", justifyContent: "center" },
  face: { position: "absolute", width: AV, height: AV, borderRadius: AV / 2, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  meTag: { position: "absolute", minWidth: 22, height: 20, borderRadius: 10, paddingHorizontal: 5, alignItems: "center", justifyContent: "center" },
  fold: { minWidth: 34, height: FOLD_H, borderRadius: FOLD_H / 2, paddingHorizontal: 8, alignItems: "center", justifyContent: "center" },
  // 右下角工具：圖示＋小字說明（看得懂每一顆是做什麼的）。
  tools: { position: "absolute", right: space.sm, bottom: space.sm, gap: 6 },
  tool: { width: 58, height: 46, borderRadius: 14, borderWidth: 1, alignItems: "center", justifyContent: "center", gap: 1 },
  stat: { flex: 1, minWidth: 0, borderWidth: 1, borderRadius: radius.md, paddingVertical: space.sm, alignItems: "center", gap: 2 },
  infoBox: { borderWidth: 1, borderRadius: radius.md, padding: space.md, gap: 6 },
});
