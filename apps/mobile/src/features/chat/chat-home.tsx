import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, Text, View, type ScrollViewInstance } from "react-native";
import { onHomeReset } from "@/lib/home-reset";
import { convRowId, scrollToConv, takeChatReturn, type ConvRowEl } from "./chat-return";
import { api, CHAT_PIN_MAX, CHAT_SECRETARY, CHAT_TAB_LABEL, type ChatConv, type ChatFilter, type ChatFriends, type ChatHome as Home, type ChatPerson, type ChatTab, type ChatBroadcastAccess } from "@/api/client";
import { enablePush, pushState, type PushState } from "@/lib/web-push";
import { useSession } from "@/state/session";
import { useCommentUnread, useSystemUnread } from "@/state/unread";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Button, EmptyState, ErrorView, GuestGate, Icon, LoadingView, Screen } from "@/ui";
import { BottomSheet } from "@/ui/bottom-sheet";
import { SheetRow } from "@/ui/sheet-row";
import { flashText } from "@/ui/flash-notice";
import { CHAT_COLOR, ChatAvatar, CountDot, listTimeLabel } from "./chat-ui";
import { SystemChat } from "./system-chat";
import { RoleAvatar } from "./role-avatars";
import { LineChat } from "./line-chat";
import { FindBar, FindHeader } from "./chat-find";
import { HomeFindResults } from "./chat-home-find";

// 上方膠囊只放真人的分類；留言／系統／LINE助理在「全部」最上面的三列（杜杜龍 2026-12-18）。
const STRIP_TABS: ChatTab[] = ["all", "friend", "center", "up", "down"];
const FILTER_LABEL: Record<ChatFilter, string> = { time: "依時間排序（最新的在上面）", old: "依時間排序（最舊的在上面）", unread: "只看未讀", read: "只看已讀" };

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

/** 「全部」裡的三個角色列（順序＝分類標籤的順序）。 */
const ROLE_ROWS: { tab: "comment" | "system" | "line"; text: string }[] = [
  { tab: "comment", text: "留言回覆、有人 @ 標記你" },
  { tab: "system", text: "報名、審核、課程與成就的通知" },
  { tab: "line", text: "你和行動大學 LINE 官方帳號的紀錄" },
];

export function ConvRow({ v, onOpen, onMenu, rowRef, avatar }: { v: ChatConv; onOpen: () => void; onMenu?: () => void; rowRef?: (r: ConvRowEl | null) => void; /** 換掉頭像（「全部」裡的留言／系統／LINE助理三個角色）。 */ avatar?: React.ReactNode }) {
  const { c } = useTheme();
  const sec = v.peer.sub === CHAT_SECRETARY;
  return (
    <Pressable ref={rowRef} nativeID={v.id ? convRowId(v.id) : undefined} accessibilityRole="button" accessibilityLabel={`和${v.peer.name}的聊天${v.unread ? `，${v.unread} 則未讀` : ""}`} onPress={onOpen} onLongPress={onMenu} delayLongPress={350} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.lg, paddingVertical: 10, backgroundColor: pressed ? c.border : "transparent" })}>
      {avatar ?? <ChatAvatar url={v.peer.avatarUrl} name={v.peer.name} size={54} secretary={sec} />}
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 16, fontWeight: "700", color: c.text }}>{v.peer.name}</Text>
          {/* 「官方」小標籤不可被擠成兩行（杜杜龍 2026-12-18 回報秘書那一列沒對齊）。 */}
          {sec ? <Text numberOfLines={1} style={{ flexShrink: 0, fontSize: 11, lineHeight: 15, fontWeight: "700", color: CHAT_COLOR.green, borderWidth: 1, borderColor: CHAT_COLOR.green, borderRadius: 4, paddingHorizontal: 4 }}>官方</Text> : null}
          {v.pinned ? <View style={{ flexShrink: 0 }}><Icon name="pin" size={13} color={c.textMuted} /></View> : null}
        </View>
        <Text numberOfLines={1} style={{ fontSize: 13, color: c.textMuted }}>{v.lastText || (sec ? "有任何問題，都可以在這裡問秘書" : "")}</Text>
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
  const commentUnread = useCommentUnread();
  const systemUnread = useSystemUnread() - commentUnread;
  // 好友／中心／上線／下線：點開分類就自動列出這一類的所有人（還沒聊過的也列，點了直接聊天，不用再加好友；杜杜龍 2026-12-18）。
  const [people, setPeople] = useState<ChatFriends | null>(null);
  // 右上角重新整理（杜杜龍 2026-12-18）：清單、名單都重讀，伺服器也重新向會員中心讀一次全體會員的中心與上手。
  const [refreshed, setRefreshed] = useState(0);
  const [spin, setSpin] = useState(false);
  const listTab = tab === "friend" || tab === "center" || tab === "up" || tab === "down";
  const byTime = filter === "time" || filter === "old";
  // ── 右上角放大鏡（杜杜龍 2026-12-18，照 LINE）：只搜尋目前這一頁（這個分類的人和訊息；AI助理＝那一位的訊息）。 ──
  const [finding, setFinding] = useState(false);
  const [fq, setFq] = useState("");
  // ── 右上角群發（杜杜龍 2026-12-18）：任何人都看得到；沒有中心職務的人灰色，按了說明原因。 ──
  const [bc, setBc] = useState<ChatBroadcastAccess | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (!member) return;
      let alive = true;
      api<ChatBroadcastAccess>("GET", "/chat/broadcast/access").then((r) => alive && setBc(r)).catch(() => undefined);
      return () => {
        alive = false;
      };
    }, [member]),
  );
  useFocusEffect(
    useCallback(() => {
      if (!member || !listTab) return;
      let alive = true;
      api<ChatFriends>("GET", "/chat/friends").then((r) => alive && setPeople(r)).catch(() => undefined);
      return () => {
        alive = false;
      };
    }, [member, listTab, refreshed]),
  );
  const isChat = tab !== "system" && tab !== "comment" && tab !== "line";
  // 從聊天室按左上角返回（features/chat/chat-return.ts，杜杜龍 2026-12-18）：切回「全部」，讀完清單後捲到剛剛聊天的那一位。
  const [backTo, setBackTo] = useState<number | null>(null);
  const rows = useRef(new Map<number, ConvRowEl>());
  const scroller = useRef<ScrollViewInstance | null>(null);
  useFocusEffect(
    useCallback(() => {
      const id = takeChatReturn();
      if (id == null) return;
      setTab("all");
      setBackTo(id);
    }, []),
  );
  // 人已經在聊天分頁，再按一次底部「聊天」＝回到聊天首頁「全部」（杜杜龍 2026-12-18）；捲回最上面由共用 Screen 處理。
  useEffect(
    () =>
      onHomeReset(() => setTab("all"), "chat"),
    [],
  );
  useEffect(() => {
    if (backTo == null || tab !== "all" || !home) return;
    const t = setTimeout(() => {
      scrollToConv(backTo, rows.current.get(backTo), scroller.current);
      setBackTo(null);
    }, 80);
    return () => clearTimeout(t);
  }, [backTo, tab, home]);
  const key = `${tab}|${filter}`;
  const keyRef = useRef(key);
  keyRef.current = key;
  const load = useCallback(async (fresh = false) => {
    if (!member || !isChat) return;
    const k = `${tab}|${filter}`;
    try {
      const r = await api<Home>("GET", `/chat/home?tab=${tab}&filter=${filter}${fresh ? "&fresh=1" : ""}`);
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
  const refresh = async () => {
    setSpin(true);
    try {
      setMore([]);
      setNext("");
      await load(true);
      setRefreshed((n) => n + 1);
      flashText("已重新整理");
    } finally {
      setSpin(false);
    }
  };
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
  if (!member)
    return (
      <Screen noPull>
        <GuestGate icon="chatbubble-ellipses-outline" body="登入後可以在這裡和好友、同中心的夥伴聊天，也會收到開課、報名結果等系統通知。" />
      </Screen>
    );

  const unreadOf = (t: ChatTab) => (t === "system" ? systemUnread : t === "comment" ? commentUnread : t === "line" ? 0 : (home?.unread[t] ?? 0));
  const firstIds = new Set(home?.convs.map((v) => v.id));
  const convs = home ? [...home.convs, ...more.filter((v) => !firstIds.has(v.id))] : [];
  // 「寰宇總部秘書」：還沒聊過（編號 0）就先建立對話再進去。
  const openSecretary = async (v: ChatConv) => {
    if (v.id) return router.push(`/chat/${v.id}` as never);
    try {
      const r = await api<{ convId: number }>("POST", "/chat/open", { sub: CHAT_SECRETARY });
      router.push(`/chat/${r.convId}` as never);
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  const openPerson = async (p: ChatPerson) => {
    try {
      const r = await api<{ convId: number }>("POST", "/chat/open", { sub: p.sub });
      router.push(`/chat/${r.convId}` as never);
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  // 這個分類裡還沒聊過的人（已經有聊天的在上面，不重複列）；只在「依時間」時列，篩選未讀／已讀時不列。
  const talked = new Set(convs.map((v) => v.peer.sub));
  const rest: ChatPerson[] = listTab && byTime && people && !next ? (tab === "friend" ? people.friends : tab === "center" ? people.center : tab === "up" ? people.up : people.down).filter((p) => !talked.has(p.sub)) : [];
  const pin = async (v: ChatConv) => {
    setMenu(null);
    try {
      await api("POST", `/chat/convs/${v.id}/pin`, { on: !v.pinned });
      await load();
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  // 每個分類都整頁滿版（左右留白自己加）。
  const pad = space.lg;
  const top = (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: pad, gap: 2 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="聊天：篩選與排序" onPress={() => setMenu("filter")} hitSlop={8} style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
          <Text style={{ fontSize: 22, fontWeight: "800", color: c.text }}>聊天</Text>
          <Icon name="caret-down" size={14} color={c.text} />
          {filter !== "time" ? <Text style={{ fontSize: 12, color: CHAT_COLOR.green, fontWeight: "700", marginLeft: 4 }}>{filter === "unread" ? "未讀" : filter === "old" ? "舊→新" : "已讀"}</Text> : null}
        </Pressable>
        <View style={{ flex: 1 }} />
        <Pressable accessibilityRole="button" accessibilityLabel="搜尋這一頁" onPress={() => setFinding(true)} hitSlop={8} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
          <Icon name="search-outline" size={26} color={c.text} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={bc?.ok ? "群發訊息" : `群發訊息（目前不能用：${bc?.why ?? "讀取中"}）`} onPress={() => (bc?.ok ? router.push("/chat/broadcast" as never) : flashText(bc?.why ?? "正在確認你能不能群發，請稍等一下再按"))} hitSlop={8} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: bc?.ok ? 1 : 0.35 }}>
          <Icon name="megaphone-outline" size={26} color={c.text} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="重新整理" disabled={spin} onPress={() => void refresh()} hitSlop={8} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: spin ? 0.4 : 1 }}>
          <Icon name="refresh-outline" size={26} color={c.text} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="加好友" onPress={() => router.push("/chat/add" as never)} hitSlop={8} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
          <Icon name="person-add-outline" size={26} color={c.text} />
        </Pressable>
      </View>
      {/* 分類膠囊強制同一列、不能左右滑（杜杜龍 2026-12-18）：螢幕窄就一起縮小；「留言／系統／LINE助理」已在「全部」最上面，不另放膠囊。 */}
      <View style={{ flexDirection: "row", paddingHorizontal: pad, gap: 6, paddingTop: 6, paddingBottom: 2 }}>
        {STRIP_TABS.map((t) => {
          const on = t === tab;
          return (
            <Pressable key={t} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={`${CHAT_TAB_LABEL[t]}${unreadOf(t) ? `，${unreadOf(t)} 則未讀` : ""}`} onPress={() => setTab(t)} style={{ flex: 1, minWidth: 0, paddingHorizontal: 4, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: on ? c.text : "transparent", borderWidth: 1, borderColor: on ? c.text : c.border }}>
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ fontSize: 14, fontWeight: "600", color: on ? c.background : c.text }}>{CHAT_TAB_LABEL[t]}</Text>
              <View style={{ position: "absolute", top: -6, right: -2 }}><CountDot n={unreadOf(t)} /></View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
  const endFind = () => (setFinding(false), setFq(""));
  const findTop = <FindHeader value={fq} onChange={setFq} onBack={endFind} />;
  const sheets = (
    <>
      {menu === "filter" ? (
        <BottomSheet onClose={() => setMenu(null)}>
          {(["time", "old", "unread", "read"] as ChatFilter[]).map((f) => (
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
  // 「系統」分類＝和「系統」這個人的聊天室（features/chat/system-chat.tsx，杜杜龍 2026-12-18）。
  if (tab === "system" || tab === "comment") return <><SystemChat key={tab} kind={tab} top={finding ? findTop : top} banner={finding ? null : <PushReminder />} find={finding ? fq : null} />{sheets}</>;
  // 「LINE助理」＝和 LINE 官方帳號的對話紀錄（features/chat/line-chat.tsx，杜杜龍 2026-12-18）。
  if (tab === "line") return <><LineChat top={finding ? findTop : top} banner={finding ? null : <PushReminder />} find={finding ? fq : null} />{sheets}</>;
  // 聊天清單的分類：搜尋結果（聯絡人／訊息）取代清單。
  if (finding)
    return (
      <View style={{ flex: 1 }}>
        <Screen noPull top={findTop} gutter={0} gap={0}>
          <HomeFindResults q={fq} tab={tab} people={[...convs.map((v) => v.peer), ...rest]} roles={tab === "all" ? ROLE_ROWS.map((r) => ({ tab: r.tab, name: CHAT_TAB_LABEL[r.tab] })) : []} onRole={(t) => (endFind(), setTab(t))} onPerson={(p) => { const v = convs.find((x) => x.peer.sub === p.sub); if (v) router.push(`/chat/${v.id}` as never); else void openPerson(p); }} />
        </Screen>
        <FindBar pos={0} total={0} onOlder={() => undefined} onNewer={() => undefined} />
      </View>
    );
  return (
    <>
      <Screen noPull scrollerRef={scroller} top={top} gutter={0} gap={0}>
        <PushReminder />
        {!home ? (
          error ? <ErrorView message={error} onRetry={() => void load()} /> : <LoadingView />
        ) : (
          <>
            {/* 「全部」最上面固定是寰宇總部秘書（不能取消）；我就是秘書時換成「秘書信箱」。 */}
            {home.secretary ? <ConvRow v={home.secretary} onOpen={() => void openSecretary(home.secretary!)} /> : null}
            {home.box ? <ConvRow v={{ id: 0, peer: { sub: CHAT_SECRETARY, name: "秘書信箱", avatarUrl: null, center: "", rankLabel: "", rel: 0 }, lastAt: "", lastText: "你是目前的秘書，會員寫給秘書的訊息都在這裡", lastMine: false, unread: home.box.unread, pinned: true }} onOpen={() => router.push("/chat/secretary" as never)} /> : null}
            {/* 「全部」＝真的全部（杜杜龍 2026-12-18）：留言、系統、LINE助理三個分類也像三個人一樣列在這裡（專屬人像頭像），點了直接切到那個分類。 */}
            {tab === "all"
              ? ROLE_ROWS.filter((r) => byTime || (filter === "unread" ? unreadOf(r.tab) > 0 : unreadOf(r.tab) === 0)).map((r) => (
                  <ConvRow key={r.tab} avatar={<RoleAvatar kind={r.tab} size={54} />} v={{ id: 0, peer: { sub: `@${r.tab}`, name: CHAT_TAB_LABEL[r.tab], avatarUrl: null, center: "", rankLabel: "", rel: 0 }, lastAt: "", lastText: r.text, lastMine: false, unread: unreadOf(r.tab), pinned: false }} onOpen={() => setTab(r.tab)} />
                ))
              : null}
            {convs.map((v) => <ConvRow key={v.id} v={v} rowRef={(r) => { if (r) rows.current.set(v.id, r); else rows.current.delete(v.id); }} onOpen={() => router.push(`/chat/${v.id}` as never)} onMenu={() => setMenu(v)} />)}
            {rest.map((p) => <ConvRow key={p.sub} v={{ id: 0, peer: p, lastAt: "", lastText: [p.rankLabel, p.center].filter(Boolean).join("・") || "點一下開始聊天", lastMine: false, unread: 0, pinned: false }} onOpen={() => void openPerson(p)} />)}
            {convs.length === 0 && rest.length === 0 && !(listTab && byTime && !people) ? (
              <View style={{ paddingHorizontal: space.lg, paddingTop: space.md }}>
              <EmptyState
                icon="chatbubbles-outline"
                title={filter === "unread" ? "沒有未讀的訊息" : tab === "center" ? "還沒有同中心的夥伴" : tab === "up" ? "還沒有上線的資料" : tab === "down" ? "還沒有下線的資料" : "還沒有聊天"}
                body={!byTime ? undefined : tab === "center" ? "同中心的夥伴打開過新版行動大學之後，會自動出現在這裡。" : tab === "up" ? "你的上線打開過新版行動大學之後，會自動出現在這裡。" : tab === "down" ? "白金以上的夥伴，團隊名單會自動出現在這裡。" : "按上面的「好友」找人聊天，或按右上角加好友。"}
              />
              </View>
            ) : null}
          </>
        )}
        {isChat && home && next ? <View style={{ padding: space.lg }}><Button variant="secondary" label={busy ? "載入中…" : "載入更多"} disabled={busy} onPress={() => void loadMore()} fullWidth /></View> : null}
      </Screen>
      {sheets}
    </>
  );
}
