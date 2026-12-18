import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { api, CHAT_PIN_MAX, CHAT_TAB_LABEL, CHAT_TABS, type ChatConv, type ChatFilter, type ChatHome as Home, type ChatTab } from "@/api/client";
import NoticesScreen from "@/features/notices/notices-screen";
import { enablePush, pushState, type PushState } from "@/lib/web-push";
import { useSession } from "@/state/session";
import { useSystemUnread } from "@/state/unread";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Button, EmptyState, ErrorView, Icon, LoadingView, Screen } from "@/ui";
import { BottomSheet } from "@/ui/bottom-sheet";
import { SheetRow } from "@/ui/sheet-row";
import { flashText } from "@/ui/flash-notice";
import { CHAT_COLOR, ChatAvatar, CountDot, listTimeLabel } from "./chat-ui";

const FILTER_LABEL: Record<ChatFilter, string> = { time: "依時間排序（最新的在上面）", unread: "只看未讀", read: "只看已讀" };

/**
 * 每次進聊天頁都檢查通知權限（杜杜龍 2026-12-18：沒開就每次進來都提醒，不能永久關掉）。
 * 已經開了、或這個裝置不支援就不顯示。
 */
function PushReminder() {
  const { c } = useTheme();
  const [st, setSt] = useState<PushState | null>(null);
  useFocusEffect(useCallback(() => void pushState().then(setSt).catch(() => undefined), []));
  if (!st || st === "on" || st === "unsupported") return null;
  const text = st === "denied" ? "這台裝置把通知關掉了，收到訊息不會提醒你。請到手機或瀏覽器的設定，把行動大學的通知打開。" : st === "ios-needs-install" ? "iPhone／iPad 要先把行動大學「加入主畫面」，從主畫面的圖示打開，才能收到訊息通知。" : "打開通知，有人傳訊息給你才會提醒。";
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm, backgroundColor: c.accentSoft }}>
      <Icon name="notifications-outline" size={22} color={c.accentText} />
      <AppText style={{ flex: 1, color: c.accentText }}>{text}</AppText>
      {st === "off" || st === "not-ready" ? <Button label="打開通知" onPress={() => void enablePush().then((r) => (setSt(r), r === "on" && flashText("已打開通知"))).catch(() => undefined)} /> : null}
    </View>
  );
}

function ConvRow({ v, onOpen, onMenu }: { v: ChatConv; onOpen: () => void; onMenu: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`和${v.peer.name}的聊天${v.unread ? `，${v.unread} 則未讀` : ""}`} onPress={onOpen} onLongPress={onMenu} delayLongPress={350} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.lg, paddingVertical: 10, backgroundColor: pressed ? c.border : "transparent" })}>
      <ChatAvatar url={v.peer.avatarUrl} name={v.peer.name} size={54} />
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 16, fontWeight: "700", color: c.text }}>{v.peer.name}</Text>
          {v.pinned ? <Icon name="pin" size={13} color={c.textMuted} /> : null}
        </View>
        <Text numberOfLines={1} style={{ fontSize: 13, color: c.textMuted }}>{v.lastText}</Text>
      </View>
      <View style={{ alignItems: "flex-end", gap: 5, minWidth: 44 }}>
        <Text style={{ fontSize: 11, color: c.textMuted }}>{listTimeLabel(v.lastAt)}</Text>
        {v.unread ? <CountDot n={v.unread} tone="green" /> : <View style={{ height: 20 }} />}
      </View>
    </Pressable>
  );
}

/**
 * 聊天首頁（杜杜龍 2026-12-18，底部選單「通知」改成「聊天」；規則見 docs/rules/chat.md）：
 * 最上面一列：左邊「聊天▾」（篩選：時間／未讀／已讀）、「好友」、右邊只有「＋」（加好友：我的行動條碼／掃描）。
 * 第二列分類膠囊：全部、好友、中心、上線、下線、系統、LINE助理，右上角小紅泡泡＝未讀數。
 * 原本的通知頁整個放進「系統」。清單一次只讀一頁（30 個），開著的時候每 10 秒更新第一頁。
 */
export function ChatHome() {
  const { c } = useTheme();
  const { member } = useSession();
  const [tab, setTab] = useState<ChatTab>("all");
  const [filter, setFilter] = useState<ChatFilter>("time");
  const [home, setHome] = useState<Home | null>(null);
  const [more, setMore] = useState<ChatConv[]>([]);
  const [next, setNext] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<"filter" | ChatConv | null>(null);
  const [busy, setBusy] = useState(false);
  const systemUnread = useSystemUnread();
  const isChat = tab !== "system" && tab !== "line";
  const key = `${tab}|${filter}`;
  const keyRef = useRef(key);
  keyRef.current = key;
  const load = useCallback(async () => {
    if (!member || !isChat) return;
    const k = `${tab}|${filter}`;
    try {
      const r = await api<Home>("GET", `/chat/home?tab=${tab}&filter=${filter}`);
      if (keyRef.current !== k) return;
      setHome(r);
      setNext((old) => old || r.next);
      setError(null);
    } catch (e) {
      if (keyRef.current === k) setError((e as Error).message);
    }
  }, [member, isChat, tab, filter]);
  useEffect(() => {
    setHome(null);
    setMore([]);
    setNext("");
  }, [key]);
  // 在這一頁時：馬上讀一次，之後每 10 秒更新第一頁（切到別頁或手機關螢幕就停）。
  useFocusEffect(
    useCallback(() => {
      void load();
      const t = setInterval(() => (typeof document === "undefined" || document.visibilityState === "visible") && void load(), 10_000);
      return () => clearInterval(t);
    }, [load]),
  );
  const loadMore = async () => {
    if (!next || busy) return;
    setBusy(true);
    try {
      const r = await api<Home>("GET", `/chat/home?tab=${tab}&filter=${filter}&cursor=${encodeURIComponent(next)}`);
      setMore((old) => [...old, ...r.convs]);
      setNext(r.next);
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (!member) return <NoticesScreen />;

  const unreadOf = (t: ChatTab) => (t === "system" ? systemUnread : t === "line" ? 0 : (home?.unread[t] ?? 0));
  const firstIds = new Set(home?.convs.map((v) => v.id));
  const convs = home ? [...home.convs, ...more.filter((v) => !firstIds.has(v.id))] : [];
  const pin = async (v: ChatConv) => {
    setMenu(null);
    try {
      await api("POST", `/chat/convs/${v.id}/pin`, { on: !v.pinned });
      await load();
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  // 聊天清單那幾個分類整頁滿版（左右留白自己加）；「系統」沿用通知頁原本的左右留白。
  const pad = tab === "system" ? 0 : space.lg;
  const top = (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: pad, gap: space.lg }}>
        <Pressable accessibilityRole="button" accessibilityLabel="聊天：篩選與排序" onPress={() => setMenu("filter")} hitSlop={8} style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
          <Text style={{ fontSize: 22, fontWeight: "800", color: c.text }}>聊天</Text>
          <Icon name="caret-down" size={14} color={c.text} />
          {filter !== "time" ? <Text style={{ fontSize: 12, color: CHAT_COLOR.green, fontWeight: "700", marginLeft: 4 }}>{filter === "unread" ? "未讀" : "已讀"}</Text> : null}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="好友名單" onPress={() => router.push("/chat/friends" as never)} hitSlop={8}>
          <Text style={{ fontSize: 22, fontWeight: "800", color: c.textMuted }}>好友</Text>
        </Pressable>
        <View style={{ flex: 1 }} />
        <Pressable accessibilityRole="button" accessibilityLabel="加好友" onPress={() => router.push("/chat/add" as never)} hitSlop={8} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
          <Icon name="person-add-outline" size={26} color={c.text} />
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: pad, gap: space.sm, paddingTop: 6, paddingBottom: 2 }}>
        {CHAT_TABS.map((t) => {
          const on = t === tab;
          return (
            <Pressable key={t} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={`${CHAT_TAB_LABEL[t]}${unreadOf(t) ? `，${unreadOf(t)} 則未讀` : ""}`} onPress={() => setTab(t)} style={{ paddingHorizontal: 14, height: 34, borderRadius: 17, justifyContent: "center", backgroundColor: on ? c.text : "transparent", borderWidth: 1, borderColor: on ? c.text : c.border }}>
              <Text style={{ fontSize: 14, fontWeight: "600", color: on ? c.background : c.text }}>{CHAT_TAB_LABEL[t]}</Text>
              <View style={{ position: "absolute", top: -6, right: -4 }}><CountDot n={unreadOf(t)} /></View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
  const sheets = (
    <>
      {menu === "filter" ? (
        <BottomSheet onClose={() => setMenu(null)}>
          {(["time", "unread", "read"] as ChatFilter[]).map((f) => (
            <SheetRow key={f} title={FILTER_LABEL[f]} chevron={false} right={f === filter ? <Icon name="checkmark" size={22} color={CHAT_COLOR.green} /> : undefined} onPress={() => (setFilter(f), setMenu(null))} />
          ))}
        </BottomSheet>
      ) : menu ? (
        <BottomSheet onClose={() => setMenu(null)}>
          <SheetRow title={menu.pinned ? "取消釘選" : `釘選在最上面（最多 ${CHAT_PIN_MAX} 個）`} chevron={false} leading={<Icon name="pin-outline" size={22} color={c.text} />} onPress={() => void pin(menu)} />
        </BottomSheet>
      ) : null}
    </>
  );
  if (tab === "system") return <><NoticesScreen top={top} />{sheets}</>;
  return (
    <>
      <Screen top={top} gutter={0} gap={0}>
        <PushReminder />
        {tab === "line" ? (
          <EmptyState icon="chatbox-ellipses-outline" title="LINE助理的紀錄還沒開始同步" body="之後你和行動大學 LINE 官方帳號互傳的紀錄會顯示在這裡。" />
        ) : !home ? (
          error ? <ErrorView message={error} onRetry={() => void load()} /> : <LoadingView />
        ) : convs.length === 0 ? (
          <EmptyState icon="chatbubbles-outline" title={filter === "unread" ? "沒有未讀的訊息" : "還沒有聊天"} body={filter === "time" ? "按上面的「好友」找人聊天，或按右上角加好友。" : undefined} />
        ) : (
          convs.map((v) => <ConvRow key={v.id} v={v} onOpen={() => router.push(`/chat/${v.id}` as never)} onMenu={() => setMenu(v)} />)
        )}
        {isChat && home && next ? <View style={{ padding: space.lg }}><Button variant="secondary" label={busy ? "載入中…" : "載入更多"} disabled={busy} onPress={() => void loadMore()} fullWidth /></View> : null}
      </Screen>
      {sheets}
    </>
  );
}
