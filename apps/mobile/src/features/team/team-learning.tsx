import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, PanResponder, Platform, Pressable, StyleSheet, View } from "react-native";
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
import { buildTree, count, layout, type Placed } from "./team-tree";

/**
 * 我的團隊（杜杜龍 2026-12-12 改成「圈圈組織圖」，取代原本的清單看板）：
 * 每位夥伴一個圈圈（名字＋獎銜），用線連出上下線關係；預設全部展開，可以拖曳移動、放大縮小，也可以單獨收起某一位的下線。
 * 點圈圈看那位夥伴：獎銜徽章、會員基本資料、學習中／已完成／上台／留言的數量，以及個人頁、檔案庫（Line儲存櫃）入口。
 * 名單與「誰看得到誰」由會員中心判斷（協助窗口負責的會員＋白金以上自己的團隊）；名單只在這個畫面，不保存。
 */
/** 沒有權限看團隊時的說明（「我」頁的格子與這裡共用）。 */
export const TEAM_LOCK_REASON = "獎銜白金以上的領導人會自動看到自己的團隊（夥伴的上手白金、上手鑽石或會後會小組白金領導人填的是你）；中心審核員與被指定的協助窗口會看到自己負責的會員。你目前不在這些身分裡，所以還不能使用。";
const R = 38; // 圈圈半徑
const VIEW_H = 460;

export function TeamLearningBody() {
  const { c } = useTheme();
  const { member } = useSession();
  const me = useApi<AssistMe>("/assist/me");
  const [rows, setRows] = useState<TeamLearningRow[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [scale, setScale] = useState(1);
  const [pick, setPick] = useState<TeamLearningRow | null>(null);
  const [vw, setVw] = useState(0);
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

  // 拖曳移動：手指（或滑鼠）按住空白處或圈圈拖動整張圖；位移存在動畫值裡，拖的時候圈圈不用重畫。
  const pan = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const at = useRef({ x: 0, y: 0 });
  const responder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) + Math.abs(g.dy) > 6,
      onPanResponderGrant: () => pan.setOffset(at.current),
      onPanResponderMove: (_e, g) => pan.setValue({ x: g.dx, y: g.dy }),
      onPanResponderRelease: (_e, g) => {
        at.current = { x: at.current.x + g.dx, y: at.current.y + g.dy };
        pan.flattenOffset();
      },
      onPanResponderTerminate: (_e, g) => {
        at.current = { x: at.current.x + g.dx, y: at.current.y + g.dy };
        pan.flattenOffset();
      },
    }),
  ).current;
  const moveTo = (x: number, y: number) => ((at.current = { x, y }), pan.setValue({ x, y }));
  // 一開始（與名單讀完後）把「我」放在畫面上方正中間。
  const centered = useRef("");
  // 回到我的位置：我的圈圈放在畫面正中間的左右位置，上下從我這棵樹的最上面開始（上手白金、上手鑽石看得到）。
  const goMe = () => {
    const mine = lay.placed.find((p) => p.node.me);
    moveTo(vw / 2 - (mine ? mine.x : lay.width / 2) * scale, 8);
  };
  useEffect(() => {
    const key = `${vw}:${rows?.length ?? -1}:${prof.data ? 1 : 0}`;
    if (!vw || !rows || centered.current === key) return;
    centered.current = key;
    goMe();
  }, [vw, rows, lay.width, scale, prof.data]); // eslint-disable-line react-hooks/exhaustive-deps

  if (me.loading && !me.data) return <LoadingLadybug />;
  if (!me.data?.isHelper && !me.data?.isLeader) return <EmptyState icon="lock-closed-outline" title="你目前沒有可以查看的夥伴" body={TEAM_LOCK_REASON} />;
  const toggle = (id: string) => setCollapsed((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : new Set([...s, id])));
  const allIds = lay.placed.filter((p) => p.node.children.length && !p.node.me).map((p) => p.node.id);
  const round = (name: "add" | "remove" | "locate-outline", label: string, on: () => void) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={on} style={[styles.tool, { backgroundColor: c.surface, borderColor: c.border }]}>
      <Icon name={name} size={22} color={c.accentText} />
    </Pressable>
  );
  return (
    <View style={{ gap: space.sm }}>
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
      <View onLayout={(e) => setVw(Math.floor(e.nativeEvent.layout.width))} style={[styles.view, { borderColor: c.border, backgroundColor: c.surfaceMuted }, Platform.OS === "web" ? ({ touchAction: "none", cursor: "grab", userSelect: "none" } as object) : null]} {...responder.panHandlers}>
        {!rows ? <View style={styles.center}><LoadingLadybug /></View> : null}
        <Animated.View style={{ position: "absolute", left: 0, top: 0, width: lay.width, height: lay.height, transform: [{ translateX: pan.x }, { translateY: pan.y }, { scale }], ...({ transformOrigin: "0 0" } as object) }}>
          <Svg width={lay.width} height={lay.height} style={StyleSheet.absoluteFill} pointerEvents="none">
            {lay.placed.map((p) => (p.parent ? <Line key={p.node.id} x1={p.parent.x} y1={p.parent.y} x2={p.x} y2={p.y} stroke={c.accent} strokeOpacity={0.35} strokeWidth={2} /> : null))}
          </Svg>
          {lay.placed.map((p) => (
            <Bubble key={p.node.id} p={p} onOpen={() => (p.node.row ? setPick(p.node.row) : undefined)} onToggle={() => toggle(p.node.id)} />
          ))}
        </Animated.View>
        <View style={styles.tools}>
          {round("add", "放大", () => setScale((s) => Math.min(1.6, Math.round((s + 0.2) * 10) / 10)))}
          {round("remove", "縮小", () => setScale((s) => Math.max(0.4, Math.round((s - 0.2) * 10) / 10)))}
          {round("locate-outline", "回到我的位置", goMe)}
        </View>
      </View>
      {pick ? <TeamMemberSheet row={pick} onClose={() => setPick(null)} /> : null}
    </View>
  );
}

/** 一個圈圈：名字＋獎銜（收起時也一樣顯示）；有下線的人，圈圈下方有收起／展開的小按鈕（收起時顯示藏了幾位）。 */
function Bubble({ p, onOpen, onToggle }: { p: Placed; onOpen: () => void; onToggle: () => void }) {
  const { c } = useTheme();
  const meNode = !!p.node.me;
  // 只有名字的圈圈（會員資料裡填的上手，不在名單裡、或還不是行動大學會員）：虛線框、不能點。
  const nameOnly = !p.node.row && !meNode;
  const kids = p.node.children.length;
  return (
    <View style={{ position: "absolute", left: p.x - R, top: p.y - R, width: R * 2, alignItems: "center" }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${p.node.name}${p.node.rank ? `，${p.node.rank}` : ""}${kids ? `，下線 ${count(p.node)} 位` : ""}`} onPress={onOpen} disabled={meNode || nameOnly} style={[styles.bubble, { backgroundColor: meNode ? c.accent : c.surface, borderColor: p.hidden ? c.warning : nameOnly ? c.textMuted : c.accent, borderStyle: nameOnly ? "dashed" : "solid" }]}>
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
  view: { height: VIEW_H, borderWidth: 1, borderRadius: radius.md, overflow: "hidden" },
  center: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, alignItems: "center", justifyContent: "center" },
  bubble: { width: R * 2, height: R * 2, borderRadius: R, borderWidth: 2, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  fold: { marginTop: -8, minWidth: 30, height: 20, borderRadius: 10, paddingHorizontal: 6, alignItems: "center", justifyContent: "center" },
  tools: { position: "absolute", right: 8, bottom: 8, gap: 8 },
  tool: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  textBtn: { minHeight: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, justifyContent: "center" },
  stat: { flex: 1, minWidth: 0, borderWidth: 1, borderRadius: radius.md, paddingVertical: space.sm, alignItems: "center", gap: 2 },
  infoBox: { borderWidth: 1, borderRadius: radius.md, padding: space.md, gap: 6 },
});
