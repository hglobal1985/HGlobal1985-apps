import { router, useFocusEffect } from "expo-router";
import { openTab } from "@/lib/open-tab";
import { useCallback, useState, useSyncExternalStore, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, CHAT_TAB_LABEL, type ChatBroadcastAccess, type ChatTab } from "@/api/client";
import { useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { iconPx } from "@/lib/icon-px";
import { Icon } from "@/ui";
import { CountDot } from "./chat-ui";

/**
 * 聊天的上方工具列（杜杜龍 2026-12-18）：不論在聊天首頁、還是點進任何一位好友（包含留言、系統、LINE助理）的聊天室，
 * 上方工具列都固定一樣（右邊放大鏡、群發（有權限才有）、加好友；下面一排分類膠囊）；只有左邊「聊天▾」換成那一位的名字＋獎銜徽章圖。
 * 分類、中心／會後會、未讀數、能不能群發放在這裡共用（聊天首頁和聊天室看到的是同一份）。
 */
export const STRIP_TABS: ChatTab[] = ["all", "friend", "center", "up", "down"];
type NavState = { tab: ChatTab; slot: "center" | "amg"; unread: Partial<Record<ChatTab, number>>; bc: ChatBroadcastAccess | null };
let st: NavState = { tab: "all", slot: "center", unread: {}, bc: null };
const subs = new Set<() => void>();
export const chatNav = {
  get: () => st,
  set(p: Partial<NavState>) {
    st = { ...st, ...p };
    subs.forEach((f) => f());
  },
};
/** 從別的頁面直接打開聊天的某一個分類（例如「AI助理(報名與審核)」；杜杜龍 2026-12-20 報名紀錄、留言從「我」頁搬到聊天）。replace＝取代目前這一頁（舊網址轉址用）。 */
export function openChatTab(tab: ChatTab, replace = false) {
  chatNav.set({ tab });
  if (replace) router.replace("/notices");
  else openTab("/notices");
}
export function useChatNav(): NavState {
  return useSyncExternalStore(
    (cb) => (subs.add(cb), () => void subs.delete(cb)),
    () => st,
    () => st,
  );
}

export function ChatTopBar({ title, current, onTab, onSearch }: {
  /** 左邊：聊天首頁＝「聊天▾」，聊天室＝對方名字＋獎銜徽章圖。 */
  title: ReactNode;
  /** 目前選中的分類（聊天室裡沒有選中的）。 */
  current: ChatTab | null;
  onTab: (t: ChatTab) => void;
  onSearch: () => void;
}) {
  const { c } = useTheme();
  const { member } = useSession();
  const { slot, unread, bc } = useChatNav();
  // 右上角群發：只有能群發的人才出現這個圖示（杜杜龍 2026-12-18 更正：沒權限的人不顯示，讓標題列有更多空間；這是全站「灰色保持顯示」的特例）。
  useFocusEffect(
    useCallback(() => {
      if (!member) return;
      api<ChatBroadcastAccess>("GET", "/chat/broadcast/access").then((r) => chatNav.set({ bc: r })).catch(() => undefined);
    }, [member]),
  );
  // 上方工具列緊密排列（杜杜龍 2026-12-18「圖案文字左右都太寬」）：左右邊距 8、圖示鈕寬 36（高度 44、hitSlop 保持好按）。
  const pad = space.sm;
  // 平板的圖示實際比 26 大很多（lib/icon-px.ts）：按鈕寬高跟著圖示實際大小，三顆才不會擠在一起（杜杜龍 2026-12-21 iPad 回報）。
  const ip = iconPx(26);
  const btn = { width: Math.max(36, ip + 12), height: Math.max(CHAT_BAR_H, ip + 8), alignItems: "center" as const, justifyContent: "center" as const };
  return (
    <View style={{ gap: space.sm, backgroundColor: c.background }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: pad, gap: 0, height: btn.height }}>
        <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center" }}>{title}</View>
        <Pressable accessibilityRole="button" accessibilityLabel="搜尋這一頁" onPress={onSearch} hitSlop={8} style={btn}>
          <Icon name="search-outline" size={26} color={c.text} />
        </Pressable>
        {bc?.ok ? (
          <Pressable accessibilityRole="button" accessibilityLabel="群發訊息" onPress={() => router.push("/chat/broadcast" as never)} hitSlop={8} style={btn}>
            <Icon name="megaphone-outline" size={26} color={c.text} />
          </Pressable>
        ) : null}
        <Pressable accessibilityRole="button" accessibilityLabel="加好友" onPress={() => router.push("/chat/add" as never)} hitSlop={8} style={btn}>
          <Icon name="person-add-outline" size={26} color={c.text} />
        </Pressable>
      </View>
      {/* 分類膠囊強制同一列、不能左右滑（杜杜龍 2026-12-18）：螢幕窄就一起縮小。第三顆「中心」原地再按一下＝「會後會」。 */}
      <View style={{ flexDirection: "row", paddingHorizontal: space.lg, gap: 6, paddingTop: 6, paddingBottom: space.sm }}>
        {STRIP_TABS.map((t0) => {
          const t: ChatTab = t0 === "center" ? slot : t0;
          const on = t === current;
          const n = unread[t] ?? 0;
          const press = () => {
            if (t0 !== "center" || !on) return onTab(t);
            const nx = slot === "center" ? "amg" : "center";
            chatNav.set({ slot: nx });
            onTab(nx);
          };
          return (
            <Pressable key={t0} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={`${CHAT_TAB_LABEL[t]}${n ? `，${n} 則未讀` : ""}${t0 === "center" && on ? `，再按一下切換成${slot === "center" ? "會後會" : "中心"}` : ""}`} onPress={press} style={{ flex: 1, minWidth: 0, paddingHorizontal: 4, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: on ? c.text : "transparent", borderWidth: 1, borderColor: on ? c.text : c.border }}>
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ fontSize: 14, fontWeight: "600", color: on ? c.background : c.text }}>{CHAT_TAB_LABEL[t]}</Text>
              {/* 超迷你三角形：告訴大家這顆可以再按一下切換中心／會後會（杜杜龍 2026-12-18；疊在下緣，不改膠囊高度與字級）。 */}
              {t0 === "center" ? <View pointerEvents="none" style={{ position: "absolute", bottom: 0, left: 0, right: 0, alignItems: "center" }}><Icon name={slot === "center" ? "caret-down" : "caret-up"} size={8} color={on ? c.background : c.textMuted} /></View> : null}
              <View style={{ position: "absolute", top: -6, right: -2 }}><CountDot n={n} /></View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/**
 * 聊天所有畫面上方工具列的外框（杜杜龍 2026-12-19「Topbar 怎麼又不同套？做成共用模組、不要陰影，要 AI助理(網友留言) 那樣」）：
 * 聊天首頁、聊天室、系統、留言、LINE助理、秘書信箱、搜尋列都包在這一個外框裡：
 * 頂端留手機狀態列高度＋8、底色＝頁面底色、下緣一條細線，沒有任何陰影。不要再自己寫外框或用 Screen 的 top（那個有陰影）。
 */
export function ChatTopFrame({ children }: { children: ReactNode }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  return <View style={{ paddingTop: insets.top + space.sm, paddingBottom: space.sm, backgroundColor: c.background, borderBottomColor: c.border, borderBottomWidth: StyleSheet.hairlineWidth, zIndex: 5 }}>{children}</View>;
}

/**
 * 聊天各畫面左上角的返回鈕（杜杜龍 2026-12-18「聊天不論哪一個畫面都要統一一致」）：聊天室、留言、系統、LINE助理、秘書信箱都用這一顆。
 */
export function ChatBackButton({ onPress }: { onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="返回" onPress={onPress} hitSlop={6} style={{ width: 30, height: 44, marginLeft: -6, alignItems: "center", justifyContent: "center" }}>
      <Icon name="chevron-back" size={28} color={c.text} />
    </Pressable>
  );
}

/** 聊天上方工具列（名字那一列）的固定高度：每一頁都一樣，不會因為名字長而變高（杜杜龍 2026-12-19）。 */
export const CHAT_BAR_H = 44;
const NAME_FS = 22;
/** 名字的字級與行數：一行放得下＝22；放不下就縮小字體＋兩行（行高＝字高，兩行剛好塞進 44 高），最小 11。 */
function fitChatTitle(name: string, w: number): { fs: number; lines: number } {
  const units = [...name].reduce((n, ch) => n + (ch.charCodeAt(0) < 128 ? (ch === " " ? 0.3 : 0.62) : 1), 0);
  if (!w || !units) return { fs: NAME_FS, lines: 1 };
  const one = Math.floor((w - 2) / (units * 1.15)); // 粗體英文較寬，多留 15%，寧可小一點也不要被截成「…」
  // 只差一點就放得下時，寧可縮小一點維持一行，不要只掉一個字到第二行（杜杜龍 2026-12-22）。
  if (one >= 15) return { fs: Math.min(NAME_FS, one), lines: 1 };
  const two = Math.floor(((w - 2) * 2 * 0.86) / (units * 1.15));
  return { fs: Math.max(11, Math.min(Math.floor(CHAT_BAR_H / 2), two)), lines: 2 };
}

/** 聊天室、留言、系統、LINE助理、秘書信箱的左上角：返回鈕（給 onBack 才有）＋名字（＋獎銜徽章圖）。 */
export function TopTitle({ name, badge, onPress, label, after, onBack }: { name: string; badge?: ReactNode; onPress?: () => void; label?: string; after?: ReactNode; onBack?: () => void }) {
  const { c } = useTheme();
  // 量「名字可以用的寬度」＝整塊寬度 − 獎章 − 鈴鐺 − 間距（不量名字本身，否則字越縮越小）。
  const [box, setBox] = useState({ all: 0, badge: 0, after: 0 });
  const put = (k: keyof typeof box) => (e: { nativeEvent: { layout: { width: number } } }) => {
    const v = Math.floor(e.nativeEvent.layout.width);
    setBox((b) => (Math.abs(b[k] - v) > 1 ? { ...b, [k]: v } : b));
  };
  const room = box.all ? box.all - box.badge - box.after - (badge ? 3 : 0) - (after ? 3 : 0) : 0;
  const t = fitChatTitle(name, room);
  return (
    <>
    {onBack ? <ChatBackButton onPress={onBack} /> : null}
    <Pressable accessibilityRole={onPress ? "button" : "text"} accessibilityLabel={label ?? name} disabled={!onPress} onPress={onPress} hitSlop={8} onLayout={put("all")} style={{ flexDirection: "row", alignItems: "center", gap: 3, flex: 1, minWidth: 0 }}>
      {/* 獎章圖放在名字左邊（杜杜龍 2026-12-18）。 */}
      {badge ? <View onLayout={put("badge")} style={{ flexShrink: 0 }}>{badge}</View> : null}
      {/* 名字太長＝自動縮小字體、改兩行（行高＝字高，最緊密），工具列高度永遠不變（杜杜龍 2026-12-19）；名字會縮，右邊的通知鈴鐺不縮，所以不會蓋到放大鏡。 */}
      <Text
        numberOfLines={t.lines}
        style={{ flexShrink: 1, minWidth: 0, fontSize: t.fs, lineHeight: t.lines > 1 ? t.fs : Math.round(t.fs * 1.2), fontWeight: "800", color: c.text }}
      >
        {name}
      </Text>
      {after ? <View onLayout={put("after")} style={{ flexShrink: 0 }}>{after}</View> : null}
    </Pressable>
    </>
  );
}
