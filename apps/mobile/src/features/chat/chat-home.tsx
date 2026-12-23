import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { router, useFocusEffect } from "expo-router";
import { openTab } from "@/lib/open-tab";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, Text, View, type ScrollViewInstance } from "react-native";
import { onHomeReset, useReportAway } from "@/lib/home-reset";
import { convRowId, scrollToConv, takeChatReturn, type ConvRowEl } from "./chat-return";
import { api, CHAT_PIN_MAX, CHAT_SECRETARY_BOX_NAME, CHAT_REL, CHAT_TAG_TABS, type ChatTagTab, CHAT_SECRETARY, CHAT_TAB_LABEL, type ChatConv, type ChatFilter, type ChatFriends, type ChatHome as Home, type ChatPerson, type ChatTab } from "@/api/client";
import { enablePush, pushState, type PushState } from "@/lib/web-push";
import { useSession } from "@/state/session";
import { useCommentUnread, useSystemUnread } from "@/state/unread";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Button, EmptyState, ErrorView, Icon, LoadingView, LoginPrompt, Screen } from "@/ui";
import { BottomSheet } from "@/ui/bottom-sheet";
import { SheetRow } from "@/ui/sheet-row";
import { flashText } from "@/ui/flash-notice";
import { CHAT_COLOR, ChatAvatar, CountDot, PushDot, listTimeLabel, personTitle, verQuery, verTake, type ChatVer } from "./chat-ui";
import { SystemChat } from "./system-chat";
import { RoleAvatar } from "./role-avatars";
import { LineChat } from "./line-chat";
import { FindBar, FindHeader } from "./chat-find";
import { HomeFindResults } from "./chat-home-find";
import { ChatTopBar, ChatTopFrame, TopTitle, chatNav, useChatNav } from "./chat-topbar";
import { takeReturnTab } from "./chat-return";

// 分類、中心／會後會、未讀數放在共用工具列（chat-topbar.tsx），聊天室也看得到同一份。
const setTab = (t: ChatTab) => chatNav.set({ tab: t });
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

/** 釘選圓點的藍色（LINE 同款）。 */
const PIN_BLUE = "#4C7BF4";

export function ConvRow({ v, onOpen, onMenu, rowRef, avatar }: { v: ChatConv; onOpen: () => void; onMenu?: () => void; rowRef?: (r: ConvRowEl | null) => void; /** 換掉頭像（「全部」裡的留言／系統／LINE助理三個角色）。 */ avatar?: React.ReactNode }) {
  const { c } = useTheme();
  const sec = v.peer.sub === CHAT_SECRETARY;
  return (
    <Pressable ref={rowRef} nativeID={v.id ? convRowId(v.id) : undefined} accessibilityRole="button" accessibilityLabel={`和${v.peer.name}的聊天${v.unread ? `，${v.unread} 則未讀` : ""}`} onPress={onOpen} onLongPress={onMenu} delayLongPress={350} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.lg, paddingVertical: 10, backgroundColor: pressed ? c.border : "transparent" })}>
      {/* 釘選＝頭像右下角藍色圓形白色圖釘（照 LINE 一模一樣，杜杜龍 2026-12-18）；名字旁不再放小圖釘。 */}
      <View style={{ width: 54, height: 54 }}>
        {avatar ?? <ChatAvatar sub={v.peer.sub} url={v.peer.avatarUrl} name={v.peer.name} size={54} secretary={sec} badge={v.peer.badge} />}
        {v.pinned ? (
          <View accessibilityLabel="已釘選" style={{ position: "absolute", right: -4, bottom: -4, width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: c.background, backgroundColor: PIN_BLUE, alignItems: "center", justifyContent: "center" }}>
            <View style={{ transform: [{ rotate: "45deg" }] }}><MaterialCommunityIcons name="pin" size={13} color="#FFFFFF" /></View>
          </View>
        ) : null}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 16, fontWeight: "700", color: c.text }}>{personTitle(v.peer)}</Text>
          {/* 「官方」小標籤不可被擠成兩行（杜杜龍 2026-12-18 回報秘書那一列沒對齊）。 */}
          {sec ? <Text numberOfLines={1} style={{ flexShrink: 0, fontSize: 11, lineHeight: 15, fontWeight: "700", color: CHAT_COLOR.green, borderWidth: 1, borderColor: CHAT_COLOR.green, borderRadius: 4, paddingHorizontal: 4 }}>官方</Text> : null}
          {!sec ? <PushDot on={v.peer.push} /> : null}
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
  const { tab } = useChatNav();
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
  const listTab = tab === "friend" || tab === "center" || tab === "amg" || tab === "up" || tab === "down";
  // 第三顆膠囊「中心」原地再按一下＝「會後會」（同一個會後會小組；杜杜龍 2026-12-18）。後台名單裡的中心一開始就是「會後會」。
  const slotSet = useRef(false);
  const byTime = filter === "time" || filter === "old";
  // ── 右上角放大鏡（杜杜龍 2026-12-18，照 LINE）：只搜尋目前這一頁（這個分類的人和訊息；AI助理＝那一位的訊息）。 ──
  const [finding, setFinding] = useState(false);
  const [fq, setFq] = useState("");
  useFocusEffect(
    useCallback(() => {
      if (!member || !listTab) return;
      let alive = true;
      api<ChatFriends>("GET", "/chat/friends").then((r) => alive && setPeople(r)).catch(() => undefined);
      return () => {
        alive = false;
      };
    }, [member, listTab]),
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
      setTab(takeReturnTab());
      setBackTo(id);
    }, []),
  );
  useReportAway("notices", tab !== "all");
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
  const ver = useRef<ChatVer>({ v: "", at: 0 });
  const load = useCallback(async (fresh = false, tick = false) => {
    if (!member || !isChat) return;
    const k = `${tab}|${filter}`;
    // 定時更新帶版本：清單沒變伺服器只回「沒變」（省力詢問，杜杜龍 2026-12-19）。
    const vq = tick ? verQuery(ver.current) : "";
    try {
      const r = await api<Home & { v?: string; same?: boolean }>("GET", `/chat/home?tab=${tab}&filter=${filter}${fresh ? "&fresh=1" : ""}${vq ? `&${vq}` : ""}`);
      if (keyRef.current !== k) return;
      if (!verTake(ver.current, r)) return;
      setHome(r);
      if (!slotSet.current) (slotSet.current = true), r.amgFirst && chatNav.set({ slot: "amg" });
      chatNav.set({ unread: r.unread });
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
    ver.current = { v: "", at: 0 };
  }, [key]);
  // 在這一頁時：馬上讀一次，之後每 10 秒更新第一頁（切到別頁或手機關螢幕就停）。
  useFocusEffect(
    useCallback(() => {
      void load();
      const t = setInterval(() => (typeof document === "undefined" || document.visibilityState === "visible") && void load(false, true), 10_000);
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
  // AI助理(LINE)：這次打開過就先把紅色泡泡歸零（下面 unreadOf 用）。一定要放在「沒登入就提早 return」之前：
  // hook 放在提早 return 後面，登入／登出的瞬間 hook 數量會變，整頁閃「這個畫面暫時出了點問題」（杜杜龍 2026-12-21 回報）。
  const lineSeen = useRef(false);
  const tagRef = useRef({ busy: false });
  // 訪客（杜杜龍 2026-12-21）：照樣顯示聊天頁原本的樣子（上方工具列、分類、留言／系統／LINE助理三列），
  // 最上面放全站同一顆登入鈕（LoginPrompt，和首頁、課程、搜尋一樣）；點任何一處都先去登入。
  if (!member) {
    const goLogin = () => openTab({ pathname: "/me", params: { next: typeof window !== "undefined" ? window.location.pathname : "/chat" } } as never);
    return (
      <Screen noPull header={false} gutter={0} gap={0} topBar={<ChatTopFrame><ChatTopBar current="all" onTab={goLogin} onSearch={goLogin} title={<Text style={{ fontSize: 22, fontWeight: "800", color: c.text }}>聊天</Text>} /></ChatTopFrame>}>
        <View style={{ padding: space.md }}>
          <LoginPrompt />
        </View>
        {ROLE_ROWS.map((r) => (
          <ConvRow key={r.tab} avatar={<RoleAvatar kind={r.tab} size={54} />} v={{ id: 0, peer: { sub: `@${r.tab}`, name: CHAT_TAB_LABEL[r.tab], avatarUrl: null, center: "", rankLabel: "", rel: 0 }, lastAt: "", lastText: r.text, lastMine: false, unread: 0, pinned: false }} onOpen={goLogin} />
        ))}
      </Screen>
    );
  }

  // AI助理(LINE)：後端帶回沒看過的網址則數（杜杜龍 2026-12-20 紅色泡泡）；這次打開過就先歸零，等清單下次更新再以伺服器為準。
  if (tab === "line") lineSeen.current = true;
  const unreadOf = (t: ChatTab) => (t === "system" ? systemUnread : t === "comment" ? commentUnread : t === "line" ? (lineSeen.current ? 0 : (home?.line ?? 0)) : (home?.unread[t] ?? 0));
  const firstIds = new Set(home?.convs.map((v) => v.id));
  const convs = home ? [...home.convs, ...more.filter((v) => !firstIds.has(v.id))] : [];
  // 「寰宇總部祕書」：還沒聊過（編號 0）就先建立對話再進去。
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
  const rest: ChatPerson[] = listTab && byTime && people && !next ? (tab === "friend" ? people.friends : tab === "center" ? people.center : tab === "amg" ? (people.amg ?? []) : tab === "up" ? people.up : people.down).filter((p) => !talked.has(p.sub)) : [];
  // 還沒聊過的好友照「加好友的時間」和聊天一起排（杜杜龍 2026-12-18：剛加的新好友要在最上面）；沒加過好友的（只是同中心、上下線）照舊列在最後、依名字。
  const friendAt = new Map((people?.friends ?? []).flatMap((p) => (p.friendAt ? [[p.sub, p.friendAt] as const] : [])));
  const fresh = rest.filter((p) => friendAt.has(p.sub)).sort((a, b) => friendAt.get(b.sub)!.localeCompare(friendAt.get(a.sub)!));
  const others = rest.filter((p) => !friendAt.has(p.sub));
  type ListRow = { conv: ChatConv } | { person: ChatPerson };
  const listRows: ListRow[] = [...convs.filter((v) => v.pinned).map((conv) => ({ conv }))];
  {
    const open = convs.filter((v) => !v.pinned);
    let i = 0, j = 0;
    while (i < open.length || j < fresh.length) {
      if (j >= fresh.length || (i < open.length && open[i].lastAt >= friendAt.get(fresh[j].sub)!)) listRows.push({ conv: open[i++] });
      else listRows.push({ person: fresh[j++] });
    }
  }
  for (const person of others) listRows.push({ person });
  const pin = async (v: ChatConv) => {
    setMenu(null);
    try {
      // 還沒聊過的人（分類裡列出來的名單）也可以釘選：先建立對話再釘（杜杜龍 2026-12-18：所有分類的名單都能釘選）。
      const id = v.id || (await api<{ convId: number }>("POST", "/chat/open", { sub: v.peer.sub })).convId;
      await api("POST", `/chat/convs/${id}/pin`, { on: !v.pinned });
      await load();
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  // 長按名單：加到（或移出）好友／中心／上線／下線（杜杜龍 2026-12-22）。按了就生效，面板留著可以一次勾好幾個。
  const tagging = tagRef.current;
  const setTag = async (v: ChatConv, t: ChatTagTab, on: boolean) => {
    const bit = CHAT_REL[t];
    const put = (p: ChatPerson): ChatPerson => ({ ...p, rel: on ? p.rel | bit : p.rel & ~bit, tag: on ? (p.tag ?? 0) | bit : (p.tag ?? 0) & ~bit });
    const show = (x: "filter" | ChatConv | null, f: (p: ChatPerson) => ChatPerson) => (x && x !== "filter" && x.peer.sub === v.peer.sub ? { ...x, peer: f(x.peer) } : x);
    if (tagging.busy) return;
    tagging.busy = true;
    setMenu((x) => show(x, put));
    try {
      await api("POST", "/chat/tag", { sub: v.peer.sub, tab: t, on });
      setMore((old) => old.map((x) => (x.peer.sub === v.peer.sub ? { ...x, peer: put(x.peer) } : x)));
      void load();
      if (listTab) void api<ChatFriends>("GET", "/chat/friends").then(setPeople).catch(() => undefined);
    } catch (e) {
      setMenu((x) => show(x, () => v.peer));
      flashText((e as Error).message);
    } finally {
      tagging.busy = false;
    }
  };
  const top = (
    <ChatTopBar
      current={tab}
      onTab={setTab}
      onSearch={() => setFinding(true)}
      title={
        isChat ? (
          <Pressable accessibilityRole="button" accessibilityLabel="聊天：篩選與排序" onPress={() => setMenu("filter")} hitSlop={8} style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
            <Text style={{ fontSize: 22, fontWeight: "800", color: c.text }}>聊天</Text>
            <Icon name="caret-down" size={14} color={c.text} />
            {filter !== "time" ? <Text style={{ fontSize: 12, color: CHAT_COLOR.green, fontWeight: "700", marginLeft: 4 }}>{filter === "unread" ? "未讀" : filter === "old" ? "舊→新" : "已讀"}</Text> : null}
          </Pressable>
        ) : (
          // 留言／系統／LINE助理：左邊換成那一位的名字＋返回鈕（回「全部」；杜杜龍 2026-12-18 和聊天室一致）
          <TopTitle name={CHAT_TAB_LABEL[tab]} onBack={() => setTab("all")} />
        )
      }
    />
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
          <SheetRow title={menu.pinned ? "取消釘選" : `釘選在最上面（最多 ${CHAT_PIN_MAX} 個）`} chevron={false} leading={<MaterialCommunityIcons name="pin-outline" size={22} color={c.text} />} onPress={() => void pin(menu)} />
          <AppText variant="callout" tone="muted" style={{ paddingTop: space.md, paddingBottom: space.xs }}>把「{menu.peer.name}」加到分類（只有你看得到）</AppText>
          {CHAT_TAG_TABS.map((t) => {
            const mine = !!((menu.peer.tag ?? 0) & CHAT_REL[t]);
            // 「好友」分類＝所有有關係的人：只要已經在中心／上線／下線任何一個，就一定也在好友裡。
            const has = t === "friend" ? menu.peer.rel !== 0 : !!(menu.peer.rel & CHAT_REL[t]);
            const locked = has && (!mine || (t === "friend" && (menu.peer.rel & ~CHAT_REL.friend) !== 0));
            return (
              <SheetRow
                key={t}
                title={CHAT_TAB_LABEL[t]}
                subtitle={locked ? (t !== "friend" ? "系統自動分類，不能移出" : menu.peer.rel & ~CHAT_REL.friend ? "在其他分類裡的人都會列在好友" : "已經是好友") : has ? "你自己加的，再按一次移出" : undefined}
                accessibilityLabel={`${CHAT_TAB_LABEL[t]}${has ? "，已加入" : ""}`}
                chevron={false}
                disabled={locked}
                right={<Icon name={has ? "checkmark-circle" : "ellipse-outline"} size={26} color={has ? CHAT_COLOR.green : c.textMuted} />}
                onPress={() => void setTag(menu, t, !has)}
              />
            );
          })}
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
        <Screen noPull header={false} topBar={<ChatTopFrame>{findTop}</ChatTopFrame>} gutter={0} gap={0}>
          <HomeFindResults q={fq} tab={tab} people={[...convs.map((v) => v.peer), ...rest]} roles={tab === "all" ? ROLE_ROWS.map((r) => ({ tab: r.tab, name: CHAT_TAB_LABEL[r.tab] })) : []} onRole={(t) => (endFind(), setTab(t))} onPerson={(p) => { const v = convs.find((x) => x.peer.sub === p.sub); if (v) router.push(`/chat/${v.id}` as never); else void openPerson(p); }} />
        </Screen>
        <FindBar pos={0} total={0} onOlder={() => undefined} onNewer={() => undefined} />
      </View>
    );
  return (
    <>
      <Screen noPull header={false} scrollerRef={scroller} topBar={<ChatTopFrame>{top}</ChatTopFrame>} gutter={0} gap={0}>
        <PushReminder />
        {!home ? (
          error ? <ErrorView message={error} onRetry={() => void load()} /> : <LoadingView />
        ) : (
          <>
            {/* 「全部」最上面固定是寰宇總部祕書（不能取消）；我就是秘書時多一列「秘書信箱」；總部傳給我本人的訊息照樣在「寰宇總部」那一列（杜杜龍 2026-12-22）。 */}
            {home.secretary ? <ConvRow v={home.secretary} onOpen={() => void openSecretary(home.secretary!)} /> : null}
            {home.box ? <ConvRow v={{ id: 0, peer: { sub: CHAT_SECRETARY, name: CHAT_SECRETARY_BOX_NAME, avatarUrl: null, center: "", rankLabel: "", rel: 0 }, lastAt: "", lastText: "你是目前的秘書，會員寫給秘書的訊息都在這裡", lastMine: false, unread: home.box.unread, pinned: true }} onOpen={() => router.push("/chat/secretary" as never)} /> : null}
            {/* 「全部」＝真的全部（杜杜龍 2026-12-18）：留言、系統、LINE助理三個分類也像三個人一樣列在這裡（專屬人像頭像），點了直接切到那個分類。 */}
            {tab === "all"
              ? ROLE_ROWS.filter((r) => byTime || (filter === "unread" ? unreadOf(r.tab) > 0 : unreadOf(r.tab) === 0)).map((r) => (
                  <ConvRow key={r.tab} avatar={<RoleAvatar kind={r.tab} size={54} />} v={{ id: 0, peer: { sub: `@${r.tab}`, name: CHAT_TAB_LABEL[r.tab], avatarUrl: null, center: "", rankLabel: "", rel: 0 }, lastAt: "", lastText: r.text, lastMine: false, unread: unreadOf(r.tab), pinned: false }} onOpen={() => setTab(r.tab)} />
                ))
              : null}
            {listRows.map((row) => {
              if ("conv" in row) {
                const v = row.conv;
                return <ConvRow key={v.id} v={v} rowRef={(r) => { if (r) rows.current.set(v.id, r); else rows.current.delete(v.id); }} onOpen={() => router.push(`/chat/${v.id}` as never)} onMenu={() => setMenu(v)} />;
              }
              const p = row.person;
              const v: ChatConv = { id: 0, peer: p, lastAt: "", lastText: p.rankLabel || "點一下開始聊天", lastMine: false, unread: 0, pinned: false };
              return <ConvRow key={p.sub} v={v} onOpen={() => void openPerson(p)} onMenu={() => setMenu(v)} />;
            })}
            {convs.length === 0 && rest.length === 0 && !(listTab && byTime && !people) ? (
              <View style={{ paddingHorizontal: space.lg, paddingTop: space.md }}>
              <EmptyState
                icon="chatbubbles-outline"
                title={filter === "unread" ? "沒有未讀的訊息" : tab === "amg" ? "還沒有會後會小組的夥伴" : tab === "center" ? "還沒有同中心的夥伴" : tab === "up" ? "還沒有上線的資料" : tab === "down" ? "還沒有下線的資料" : "還沒有聊天"}
                body={!byTime ? undefined : tab === "amg" ? "會員資料裡「會後會小組白金領導人」填同一位的夥伴（和那位領導人）會自動出現在這裡。" : tab === "center" ? "同中心的夥伴打開過新版行動大學之後，會自動出現在這裡。" : tab === "up" ? "你的上線打開過新版行動大學之後，會自動出現在這裡。" : tab === "down" ? "白金以上的夥伴，團隊名單會自動出現在這裡。" : "按上面的「好友」找人聊天，或按右上角加好友。"}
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
