import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, PanResponder, Platform, Pressable, StyleSheet, View, type GestureResponderEvent } from "react-native";
import { router } from "expo-router";
import Svg, { Line } from "react-native-svg";
import { api, LOCKER_NAME, resolveUrl, type AssistMe, type TeamLearning, type TeamLearningRow } from "@/api/client";
import { centerTitle } from "@/features/format";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Button, EmptyState, Icon, LoadingLadybug, NoticeBox } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { SafeImage as Image } from "@/ui/safe-image";
import { AlbumSearchBar } from "@/features/courses/album-search";
import { buildTree, count, layout, type Placed, type TreeNode } from "./team-tree";

/**
 * 我的團隊（杜杜龍 2026-12-12 改成「圈圈組織圖」，取代原本的清單看板）：
 * 每位夥伴一個圈圈（名字＋獎銜），用線連出上下線關係；預設全部展開，可以拖曳移動、放大縮小，也可以單獨收起某一位的下線。
 * 點圈圈看那位夥伴：獎銜徽章、會員基本資料、學習中／已完成／上台／留言的數量，以及個人頁、檔案庫（Line儲存櫃）入口。
 * 名單與「誰看得到誰」由會員中心判斷（協助窗口負責的會員＋白金以上自己的團隊）；名單只在這個畫面，不保存。
 */
/** 沒有權限看團隊時的說明（「我」頁的格子與這裡共用）。 */
export const TEAM_LOCK_REASON = "獎銜白金以上的領導人會自動看到自己的團隊（夥伴的上手白金、上手鑽石或會後會小組白金領導人填的是你）；中心審核員與被指定的協助窗口會看到自己負責的會員。你目前不在這些身分裡，所以還不能使用。";
const R = 38; // 圈圈半徑
const MIN_S = 0.3;
const MAX_S = 2.2;
const clampS = (v: number) => Math.max(MIN_S, Math.min(MAX_S, v));
type Pt = { x: number; y: number };
type Touch = { pageX: number; pageY: number };
const dist = (a: Touch, b: Touch) => Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) || 1;
const mid = (a: Touch, b: Touch): Pt => ({ x: (a.pageX + b.pageX) / 2, y: (a.pageY + b.pageY) / 2 });

/**
 * 我的團隊整頁（`app/team.tsx`；杜杜龍 2026-12-12：從「我」頁按「我的團隊」另開一頁、保持上方工具列、組織圖沒有外框、整頁都是圖）。
 * 手勢：一指拖曳移動、兩指放大縮小（以兩指中間為中心，跟著手指同步、不重畫圈圈），網頁滑鼠滾輪＝上下左右移動、觸控板捏合／Ctrl＋滾輪＝縮放。
 * 拖曳超出邊界會越拉越緊（橡皮筋），放手自動彈回，圖不會被拖到看不見（杜杜龍 2026-12-12 回報常常拖太遠圖不見）。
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
  useEffect(() => {
    if (me.data?.isHelper || me.data?.isLeader) void load();
  }, [me.data?.isHelper, me.data?.isLeader]); // eslint-disable-line react-hooks/exhaustive-deps

  // 我自己的上手白金、上手鑽石（會員中心資料）：畫在我的圈圈上面（杜杜龍 2026-12-12）。
  const prof = useApi<{ legalName?: string; fields?: Record<string, { value?: string } | undefined> }>(member && !member.demo ? "/me/central-profile" : null);
  const fv = (k: string) => prof.data?.fields?.[k]?.value ?? "";
  const tree = useMemo(
    () => buildTree(rows ?? [], { id: member?.sub ?? "", name: member?.legalName || member?.name || "我", rank: member?.rankLabel ?? "", uplinePlatinum: fv("upline_platinum"), uplineDiamond: fv("upline_diamond"), names: [member?.name ?? "", prof.data?.legalName ?? ""] }),
    [rows, member?.sub, member?.legalName, member?.name, member?.rankLabel, prof.data], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const lay = useMemo(() => layout(tree, collapsed), [tree, collapsed]);

  // ---- 移動與縮放：位置（tx, ty）與倍數（s）放在動畫值裡，手指移動時直接改畫面、不重畫圈圈（才會絲滑）。 ----
  const tx = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(0)).current;
  const sc = useRef(new Animated.Value(1)).current;
  const cur = useRef({ x: 0, y: 0, s: 1 });
  const dims = useRef({ vw: 0, vh: 0, cw: 0, ch: 0 });
  dims.current = { vw: box.w, vh: box.h, cw: lay.width, ch: lay.height };
  const origin = useRef<Pt>({ x: 0, y: 0 }); // 圖框左上角在螢幕上的位置（兩指中心換算用）
  const viewRef = useRef<{ measureInWindow?: (cb: (x: number, y: number) => void) => void } | null>(null);
  /**
   * 允許的位置範圍：圖的邊緣最多拉到畫面中線（任何一個圈圈都能移到畫面中間，但整張圖永遠至少佔半個畫面，不會拖到看不見）。
   * extra＝再多給的空間（拖曳中用橡皮筋超出一點，放手彈回）。
   */
  const bounds = (s: number, extra = 0) => {
    const { vw, vh, cw, ch } = dims.current;
    const w = cw * s;
    const h = ch * s;
    // 圖的左邊最多到畫面中線、右邊最少到畫面中線（上下同理）。
    return { x0: vw / 2 - w - extra, x1: vw / 2 + extra, y0: vh / 2 - h - extra, y1: vh / 2 + extra };
  };
  /** 超出範圍的部分只跟著走三分之一（越拉越緊），放手再彈回。 */
  const rubber = (v: number, lo: number, hi: number) => (v < lo ? lo - (lo - v) / 3 : v > hi ? hi + (v - hi) / 3 : v);
  const show = (x: number, y: number, s: number) => {
    cur.current = { x, y, s };
    tx.setValue(x);
    ty.setValue(y);
    sc.setValue(s);
  };
  const animateTo = (x: number, y: number, s: number, ms = 220) => {
    const b = bounds(s);
    const nx = Math.max(b.x0, Math.min(b.x1, x));
    const ny = Math.max(b.y0, Math.min(b.y1, y));
    cur.current = { x: nx, y: ny, s };
    Animated.parallel([
      Animated.timing(tx, { toValue: nx, duration: ms, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
      Animated.timing(ty, { toValue: ny, duration: ms, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
      Animated.timing(sc, { toValue: s, duration: ms, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
    ]).start();
  };
  const settle = () => animateTo(cur.current.x, cur.current.y, cur.current.s, 260);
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
  const g = useRef({ n: 0, start: { x: 0, y: 0, s: 1 }, p0: { x: 0, y: 0 } as Pt, d0: 1, anchor: { x: 0, y: 0 } as Pt });
  const begin = (t: Touch[]) => {
    g.current.n = t.length;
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
      const b = bounds(s2, 0);
      show(rubber(x, b.x0, b.x1), rubber(y, b.y0, b.y1), s2);
    } else if (t[0]) {
      const b = bounds(st.s, 0);
      show(rubber(st.x + t[0].pageX - g.current.p0.x, b.x0, b.x1), rubber(st.y + t[0].pageY - g.current.p0.y, b.y0, b.y1), st.s);
    }
  };
  const touchesOf = (e: GestureResponderEvent): Touch[] => {
    const t = (e.nativeEvent.touches ?? []) as unknown as Touch[];
    return t.length ? Array.from(t) : [{ pageX: e.nativeEvent.pageX, pageY: e.nativeEvent.pageY }];
  };
  const responder = useRef(
    PanResponder.create({
      // 兩根手指一放上就接手（就算第一根按在圈圈上），一根手指要移動超過 6 才算拖曳（點圈圈不會誤觸）。
      onStartShouldSetPanResponderCapture: (e) => (e.nativeEvent.touches?.length ?? 0) >= 2,
      onMoveShouldSetPanResponderCapture: (e, gs) => (e.nativeEvent.touches?.length ?? 0) >= 2 || Math.abs(gs.dx) + Math.abs(gs.dy) > 6,
      onMoveShouldSetPanResponder: (_e, gs) => Math.abs(gs.dx) + Math.abs(gs.dy) > 6,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => begin(touchesOf(e)),
      onPanResponderMove: (e) => move(touchesOf(e)),
      onPanResponderRelease: settle,
      onPanResponderTerminate: settle,
    }),
  ).current;
  const measureOrigin = () => viewRef.current?.measureInWindow?.((x, y) => (origin.current = { x, y }));
  // 網頁：滑鼠滾輪＝移動；觸控板捏合（瀏覽器送 Ctrl＋滾輪）或按住 Ctrl 滾＝以游標為中心縮放。
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const el = viewRef.current as unknown as HTMLElement | null;
    if (!el?.addEventListener) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey) zoomAt({ x: e.clientX - r.left, y: e.clientY - r.top }, cur.current.s * Math.exp(-e.deltaY / 200), false);
      else {
        const b = bounds(cur.current.s, 0);
        show(rubber(cur.current.x - e.deltaX, b.x0, b.x1), rubber(cur.current.y - e.deltaY, b.y0, b.y1), cur.current.s);
      }
      clearTimeout(timer);
      timer = setTimeout(settle, 160);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => (el.removeEventListener("wheel", onWheel), clearTimeout(timer));
  }, [box.w > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  /** 把某個圈圈移到畫面中間（上下偏上）。 */
  const focus = (id: string, s = Math.max(cur.current.s, 1)) => {
    const p = lay.placed.find((x) => x.node.id === id);
    if (!p) return;
    animateTo(box.w / 2 - p.x * s, box.h * 0.35 - p.y * s, s, 320);
  };
  // 回到我的位置：我的圈圈在左右正中間，上下從我這棵樹的最上面開始（上手白金、上手鑽石看得到）。
  const goMe = () => {
    const mine = lay.placed.find((p) => p.node.me);
    const s = cur.current.s;
    animateTo(box.w / 2 - (mine ? mine.x : lay.width / 2) * s, 12, s, 320);
  };
  /** 看全圖：整張圖縮到放得進畫面（最小 0.3 倍）。 */
  const fitAll = () => {
    const s = clampS(Math.min((box.w - 16) / Math.max(lay.width, 1), (box.h - 16) / Math.max(lay.height, 1), 1));
    animateTo((box.w - lay.width * s) / 2, Math.max(8, (box.h - lay.height * s) / 2), s, 320);
  };
  // 一開始（與名單讀完後）把「我」放在畫面上方正中間。
  const centered = useRef("");
  useEffect(() => {
    const key = `${box.w}:${box.h}:${rows?.length ?? -1}:${prof.data ? 1 : 0}`;
    if (!box.w || !rows || centered.current === key) return;
    centered.current = key;
    const mine = lay.placed.find((p) => p.node.me);
    show(box.w / 2 - (mine ? mine.x : lay.width / 2) * cur.current.s, 12, cur.current.s);
  }, [box.w, box.h, rows, lay.width, prof.data]); // eslint-disable-line react-hooks/exhaustive-deps

  // 找夥伴：輸入名字，從名單裡挑出來；點了自動展開他上面收起的人、把他移到畫面中間並亮起來。
  const hits = useMemo(() => {
    const k = q.trim().toLowerCase();
    if (!k) return [];
    const out: TreeNode[] = [];
    const walk = (n: TreeNode) => {
      if (!n.virtual && n.name.toLowerCase().includes(k)) out.push(n);
      n.children.forEach(walk);
    };
    walk(tree);
    return out.slice(0, 8);
  }, [q, tree]);
  const [pendingFocus, setPendingFocus] = useState<string | null>(null);
  const jump = (id: string) => {
    const path: string[] = [];
    const find = (n: TreeNode): boolean => (n.id === id ? true : n.children.some((k) => (find(k) ? (path.push(n.id), true) : false)));
    find(tree);
    setCollapsed((s0) => new Set([...s0].filter((x) => !path.includes(x))));
    setQ("");
    setPendingFocus(id);
    setFlash(id);
    setTimeout(() => setFlash((f) => (f === id ? null : f)), 3000);
  };
  useEffect(() => {
    if (!pendingFocus) return;
    focus(pendingFocus, 1);
    setPendingFocus(null);
  }, [pendingFocus, lay]); // eslint-disable-line react-hooks/exhaustive-deps

  if (me.loading && !me.data) return <LoadingLadybug />;
  if (!me.data?.isHelper && !me.data?.isLeader) return <EmptyState icon="lock-closed-outline" title="你目前沒有可以查看的夥伴" body={TEAM_LOCK_REASON} />;
  const toggle = (id: string) => setCollapsed((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : new Set([...s, id])));
  const allIds = lay.placed.filter((p) => p.node.children.length && !p.node.me).map((p) => p.node.id);
  const round = (name: "add" | "remove" | "locate-outline" | "scan-outline", label: string, on: () => void) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={on} style={[styles.tool, { backgroundColor: c.surface, borderColor: c.border }]}>
      <Icon name={name} size={22} color={c.accentText} />
    </Pressable>
  );
  const center = (): Pt => ({ x: box.w / 2, y: box.h / 2 });
  return (
    <View style={{ flex: 1 }}>
      <View style={styles.top}>
        {error ? <NoticeBox tone="warning" text={error} /> : null}
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
          <AppText variant="callout" style={{ flex: 1, fontWeight: "800" }}>
            {rows ? `共 ${rows.length} 位夥伴` : "讀取中…"}
            {more ? "（還在讀取）" : ""}
          </AppText>
          <Pressable accessibilityRole="button" onPress={() => setCollapsed(collapsed.size ? new Set() : new Set(allIds))} disabled={!allIds.length && !collapsed.size} style={[styles.textBtn, { borderColor: c.accent }]}>
            <AppText variant="caption" style={{ color: c.accentText, fontWeight: "800" }}>{collapsed.size ? "全部展開" : "全部收起"}</AppText>
          </Pressable>
        </View>
        <AlbumSearchBar q={q} setQ={setQ} noTag placeholder="找夥伴：輸入名字" />
      </View>
      <View
        ref={viewRef as never}
        onLayout={(e) => (setBox({ w: Math.floor(e.nativeEvent.layout.width), h: Math.floor(e.nativeEvent.layout.height) }), measureOrigin())}
        style={[styles.view, Platform.OS === "web" ? ({ touchAction: "none", cursor: "grab", userSelect: "none" } as object) : null]}
        {...responder.panHandlers}
      >
        {!rows ? <View style={styles.center}><LoadingLadybug /></View> : null}
        <Animated.View style={{ position: "absolute", left: 0, top: 0, width: lay.width, height: lay.height, transform: [{ translateX: tx }, { translateY: ty }, { scale: sc }], ...({ transformOrigin: "0 0" } as object) }}>
          <Svg width={lay.width} height={lay.height} style={StyleSheet.absoluteFill} pointerEvents="none">
            {lay.placed.map((p) => (p.parent ? <Line key={p.node.id} x1={p.parent.x} y1={p.parent.y} x2={p.x} y2={p.y} stroke={c.accent} strokeOpacity={0.35} strokeWidth={2} /> : null))}
          </Svg>
          {lay.placed.map((p) => (
            <Bubble key={p.node.id} p={p} lit={flash === p.node.id} onOpen={() => (p.node.row ? setPick(p.node.row) : undefined)} onToggle={() => toggle(p.node.id)} />
          ))}
        </Animated.View>
        {/* 找夥伴的結果：疊在圖的最上面，點了跳過去。 */}
        {hits.length ? (
          <View style={[styles.hits, { backgroundColor: c.surface, borderColor: c.border }]}>
            {hits.map((n) => (
              <Pressable key={n.id} accessibilityRole="button" onPress={() => jump(n.id)} style={({ pressed }) => [styles.hit, { borderColor: c.border }, pressed && { backgroundColor: c.accentSoft }]}>
                <AppText style={{ flex: 1, fontWeight: "700" }} numberOfLines={1}>{n.name}</AppText>
                <AppText variant="caption" tone="muted" numberOfLines={1}>{n.rank || (n.row ? "" : "（只有名字）")}</AppText>
              </Pressable>
            ))}
          </View>
        ) : q.trim() ? (
          <View style={[styles.hits, { backgroundColor: c.surface, borderColor: c.border, padding: space.md }]}>
            <AppText tone="muted">找不到「{q.trim()}」</AppText>
          </View>
        ) : null}
        <View style={styles.tools}>
          {round("add", "放大", () => zoomAt(center(), cur.current.s * 1.3, true))}
          {round("remove", "縮小", () => zoomAt(center(), cur.current.s / 1.3, true))}
          {round("scan-outline", "看全圖", fitAll)}
          {round("locate-outline", "回到我的位置", goMe)}
        </View>
      </View>
      {pick ? <TeamMemberSheet row={pick} onClose={() => setPick(null)} /> : null}
    </View>
  );
}

/** 一個圈圈：名字＋獎銜（收起時也一樣顯示）；有下線的人，圈圈下方有收起／展開的小按鈕（收起時顯示藏了幾位）。 */
function Bubble({ p, lit = false, onOpen, onToggle }: { p: Placed; /** 剛用「找夥伴」跳過來：亮橘色粗框 3 秒。 */ lit?: boolean; onOpen: () => void; onToggle: () => void }) {
  const { c } = useTheme();
  const meNode = !!p.node.me;
  // 只有名字的圈圈（會員資料裡填的上手，不在名單裡、或還不是行動大學會員）：虛線框、不能點。
  const nameOnly = !p.node.row && !meNode;
  const kids = p.node.children.length;
  return (
    <View style={{ position: "absolute", left: p.x - R, top: p.y - R, width: R * 2, alignItems: "center" }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${p.node.name}${p.node.rank ? `，${p.node.rank}` : ""}${kids ? `，下線 ${count(p.node)} 位` : ""}`} onPress={onOpen} disabled={meNode || nameOnly} style={[styles.bubble, { backgroundColor: meNode ? c.accent : c.surface, borderColor: lit ? c.warning : p.hidden ? c.warning : nameOnly ? c.textMuted : c.accent, borderStyle: nameOnly && !lit ? "dashed" : "solid" }, lit && { borderWidth: 5 }]}>
        <AppText numberOfLines={2} style={{ fontSize: 13, lineHeight: 16, fontWeight: "800", textAlign: "center", color: meNode ? c.textOnAccent : c.text }}>{p.node.name}</AppText>
        {p.node.rank ? <AppText numberOfLines={1} style={{ fontSize: 10, lineHeight: 13, textAlign: "center", color: meNode ? c.textOnAccent : c.accentText }}>{p.node.rank}</AppText> : null}
      </Pressable>
      {kids ? (
        <Pressable accessibilityRole="button" accessibilityLabel={p.hidden ? `展開${p.node.name}的下線 ${p.hidden} 位` : `收起${p.node.name}的下線`} hitSlop={8} onPress={onToggle} style={[styles.fold, { backgroundColor: p.hidden ? c.warning : c.accent }]}>
          <AppText style={{ fontSize: 11, lineHeight: 14, fontWeight: "800", color: "#fff" }}>{p.hidden ? `＋${p.hidden}` : "－"}</AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

type PersonLite = { avatar: string | null; rank: { rankLabel: string; rankBadge: string | null } | null; title?: string; code?: string | null; lockerPath?: string | null; sharer: { lessons: unknown[] } | null; learner: { learning: unknown[]; completed: unknown[]; comments: unknown[] } | null };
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
        {avatar ? <Image source={{ uri: resolveUrl(avatar) }} style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: c.surfaceMuted }} accessibilityIgnoresInvertColors /> : <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}><AppText variant="title" style={{ color: c.accentText }}>{row.name.slice(0, 1)}</AppText></View>}
        <View style={{ flex: 1, minWidth: 0 }}>
          <AppText variant="headline" numberOfLines={1}>{row.name}</AppText>
          <AppText variant="callout" numberOfLines={1} style={{ color: c.accentText, fontWeight: "700" }}>{data?.rank?.rankLabel || row.rankLabel || "（未填獎銜）"}</AppText>
        </View>
        {data?.rank?.rankBadge ? <Image source={{ uri: resolveUrl(data.rank.rankBadge) }} style={{ width: 64, height: 64 }} resizeMode="contain" accessibilityIgnoresInvertColors /> : null}
      </View>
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
  bubble: { width: R * 2, height: R * 2, borderRadius: R, borderWidth: 2, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  fold: { marginTop: -8, minWidth: 30, height: 20, borderRadius: 10, paddingHorizontal: 6, alignItems: "center", justifyContent: "center" },
  tools: { position: "absolute", right: space.md, bottom: space.md, gap: 8 },
  tool: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  textBtn: { minHeight: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, justifyContent: "center" },
  stat: { flex: 1, minWidth: 0, borderWidth: 1, borderRadius: radius.md, paddingVertical: space.sm, alignItems: "center", gap: 2 },
  infoBox: { borderWidth: 1, borderRadius: radius.md, padding: space.md, gap: 6 },
});
