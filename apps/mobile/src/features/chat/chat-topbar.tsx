import { router, useFocusEffect } from "expo-router";
import { useCallback, useSyncExternalStore, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { api, CHAT_TAB_LABEL, type ChatBroadcastAccess, type ChatTab } from "@/api/client";
import { useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { Icon } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { CountDot } from "./chat-ui";

/**
 * 聊天的上方工具列（杜杜龍 2026-12-18）：不論在聊天首頁、還是點進任何一位好友（包含留言、系統、LINE助理）的聊天室，
 * 上方工具列都固定一樣（右邊放大鏡、群發、重新整理、加好友；下面一排分類膠囊）；只有左邊「聊天▾」換成那一位的名字＋獎銜徽章圖。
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
export function useChatNav(): NavState {
  return useSyncExternalStore(
    (cb) => (subs.add(cb), () => void subs.delete(cb)),
    () => st,
    () => st,
  );
}

export function ChatTopBar({ title, current, onTab, onSearch, onRefresh, spin, top = 0 }: {
  /** 左邊：聊天首頁＝「聊天▾」，聊天室＝對方名字＋獎銜徽章圖。 */
  title: ReactNode;
  /** 目前選中的分類（聊天室裡沒有選中的）。 */
  current: ChatTab | null;
  onTab: (t: ChatTab) => void;
  onSearch: () => void;
  onRefresh: () => void;
  spin?: boolean;
  top?: number;
}) {
  const { c } = useTheme();
  const { member } = useSession();
  const { slot, unread, bc } = useChatNav();
  // 右上角群發（任何人都看得到；不能用的人灰色，按了說明原因）。
  useFocusEffect(
    useCallback(() => {
      if (!member) return;
      api<ChatBroadcastAccess>("GET", "/chat/broadcast/access").then((r) => chatNav.set({ bc: r })).catch(() => undefined);
    }, [member]),
  );
  const pad = space.lg;
  const btn = { width: 44, height: 44, alignItems: "center" as const, justifyContent: "center" as const };
  return (
    <View style={{ gap: space.sm, paddingTop: top, backgroundColor: c.background }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: pad, gap: 2, minHeight: 44 }}>
        <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center" }}>{title}</View>
        <Pressable accessibilityRole="button" accessibilityLabel="搜尋這一頁" onPress={onSearch} hitSlop={8} style={btn}>
          <Icon name="search-outline" size={26} color={c.text} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={bc?.ok ? "群發訊息" : `群發訊息（目前不能用：${bc?.why ?? "讀取中"}）`} onPress={() => (bc?.ok ? router.push("/chat/broadcast" as never) : flashText(bc?.why ?? "正在確認你能不能群發，請稍等一下再按"))} hitSlop={8} style={[btn, { opacity: bc?.ok ? 1 : 0.35 }]}>
          <Icon name="megaphone-outline" size={26} color={c.text} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="重新整理" disabled={spin} onPress={onRefresh} hitSlop={8} style={[btn, { opacity: spin ? 0.4 : 1 }]}>
          <Icon name="refresh-outline" size={26} color={c.text} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="加好友" onPress={() => router.push("/chat/add" as never)} hitSlop={8} style={btn}>
          <Icon name="person-add-outline" size={26} color={c.text} />
        </Pressable>
      </View>
      {/* 分類膠囊強制同一列、不能左右滑（杜杜龍 2026-12-18）：螢幕窄就一起縮小。第三顆「中心」原地再按一下＝「會後會」。 */}
      <View style={{ flexDirection: "row", paddingHorizontal: pad, gap: 6, paddingTop: 6, paddingBottom: space.sm }}>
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
              <View style={{ position: "absolute", top: -6, right: -2 }}><CountDot n={n} /></View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** 聊天室、留言、系統、LINE助理的左上角：名字（＋獎銜徽章圖）。 */
export function TopTitle({ name, badge, onPress, label }: { name: string; badge?: ReactNode; onPress?: () => void; label?: string }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole={onPress ? "button" : "text"} accessibilityLabel={label ?? name} disabled={!onPress} onPress={onPress} hitSlop={8} style={{ flexDirection: "row", alignItems: "center", gap: 6, maxWidth: "100%" }}>
      <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 22, fontWeight: "800", color: c.text }}>{name}</Text>
      {badge ? <View style={{ flexShrink: 0 }}>{badge}</View> : null}
    </Pressable>
  );
}
