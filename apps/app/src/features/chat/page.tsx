/** 聊天首頁：寰宇總部、AI助理、釘選的、每一個對話（三位各自一頁：/chat/comment、/chat/task、/chat/line，通知都在那裡）。/chat?as=sec＝總部信箱、/chat?as=c-編號＝那個中心的信箱。 */
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { go, useStay } from "@kit/layers";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { choiceSheet, EmptyState, ErrorView, IconButton, lazyPart, List, LoadingRow, LoginPrompt, Screen, SkeletonRows, TopBarButton } from "@kit/ui";
import { askRoom, type AskTalk } from "@shared/asks.ts";
import { CENTER_BOX_NAME, HELPER_NAME, HQ_BOX_NAME, asOfUnit, helperPath, type ChatDesk, type ChatHelper, type ChatRow, type ChatSort, type ChatTab } from "@shared/chat.ts";
import { NOTICE_HELPERS } from "@shared/notice-types/def.ts";
import { useAgain, useAway } from "@/shell/again.ts";
import { still } from "@/shell/still.ts";
import { AiFace } from "../ask/ai-face.tsx";
import { listTime, type Sec, secOf, sortBots, withAi } from "./core.ts";
import { Helper, HqMark } from "./face.tsx";
import { HIDDEN } from "./hide.ts";
import { homeKey, loadHome, moreHome, useHome } from "./home-store.ts";
import { ConvRow, ROW, RowFrame } from "./row.tsx";
import { Tabs } from "./tabs.tsx";

const Search = lazyPart(() => import("./search"));
const DeskSheet = lazyPart(() => import("./desk-sheet"));
const PushAsk = lazyPart(() => import("@/features/notices/push-ask"));

export default still(function ChatPage() {
  const q = useLocalSearchParams<{ as?: string }>();
  const { state, viewAs } = useSession();
  const sec = secOf(q.as);
  useAway("chat", !!sec);
  useAgain("chat", () => sec && go("/chat", "back"));
  if (state === "guest") return <Guest />;
  if (viewAs)
    return (
      <Screen root title="聊天">
        <EmptyState icon="lock-closed-outline" title="聊天內容只有本人看得到" body="用別人的身分看畫面時，不會顯示他的聊天。" />
      </Screen>
    );
  return <Home sec={sec} key={sec || "me"} />;
});
const SORTS: { key: ChatSort; label: string }[] = [
  { key: "new", label: "依時間排序（最新的在上面）" },
  { key: "old", label: "依時間排序（最舊的在上面）" },
  { key: "unread", label: "只看未讀" },
  { key: "read", label: "只看已讀" },
];
/** 總部、中心的信箱：每一列還會標「對方已讀、未讀」，這裡說清楚是「我們」看過了沒。 */
const SEC: Partial<Record<ChatSort, string>> = { unread: "只看寫來還沒看的", read: "只看不用處理的" };
function Home({ sec }: { sec: Sec }) {
  const { big, c, sp } = useTheme();
  const [tab, setTab] = useStay<ChatTab>("tab", "all");
  const [sort, setSort] = useStay<ChatSort>("sort", "new");
  const [finding, setFinding] = useState(false);
  const key = homeKey(sec, tab, sort);
  const { h, fail, more } = useHome(key);
  const top = tab === "all" && sort === "new" ? h?.top : null;
  const pins = h?.pins ?? [];
  // 我問過的「AI 某某」和其他對話排在一起（杜杜龍 2026-12-27）；AI 沒有「還沒讀」，只看未讀的時候不列。
  const ai = tab === "all" && sort !== "unread" ? (h?.top?.ai ?? []) : [];
  const bots = h?.bots ? sortBots(h.bots, sort) : null;
  const items: (ChatRow | AskTalk)[] = bots ? bots.people : h ? [...pins, ...withAi(h.items, ai, { more: !!h.next, old: sort === "old" })] : [];
  const pickSort = async () => {
    const sorts = SORTS.map((s) => ({ ...s, label: (sec && SEC[s.key]) || s.label, selected: s.key === sort }));
    const k = await choiceSheet({ title: "怎麼排", options: sec ? sorts : [...sorts, { key: HIDDEN, label: `已隱藏的對話（${h?.hidden ?? 0} 個）`, icon: "eye-off-outline" }] });
    if (k === HIDDEN) return go(HIDDEN);
    if (k) setSort(k as ChatSort);
  };
  const menu = async () => {
    const k = await choiceSheet({ title: "聊天", options: [{ key: "/chat/broadcast", label: "群發訊息", icon: "megaphone-outline" }, { key: "/chat/add", label: "加好友", icon: "person-add-outline" }] });
    if (k) go(k);
  };
  return (
    <Screen
      root={!sec}
      up="/chat"
      title={sec === "sec" ? HQ_BOX_NAME : sec ? (h?.self ? `${h.self}廣播系統` : CENTER_BOX_NAME) : "聊天"}
      subtitle={sec ? "會員寫來的，和每一位看過最新訊息了沒" : undefined}
      gap={12}
      right={
        <>
          {/* 字放很大時一排放不下四顆，群發和加好友收成一顆。 */}
          {big && !sec ? (
            <TopBarButton icon="add-circle-outline" label="群發訊息、加好友" tone="text" onPress={() => void menu()} />
          ) : (
            <>
              <TopBarButton icon="megaphone-outline" label="群發訊息" tone="text" href={`/chat/broadcast${sec ? `?as=${sec === "sec" ? "hq" : sec}` : ""}`} />
              {sec ? null : <TopBarButton icon="person-add-outline" label="加好友" tone="text" href="/chat/add" />}
            </>
          )}
          {/* 搜尋的位置要和伺服器先畫的外框（stage/view/frame.ts）一樣，換手時才不會跳。 */}
          <TopBarButton icon="search" label="搜尋聊天" tone="text" onPress={() => setFinding(true)} />
        </>
      }
      top={
        <View style={{ flexDirection: "row", alignItems: "center", gap: sp(2) }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Tabs value={tab} onChange={setTab} unread={h?.unread} amgFirst={h?.top?.amgFirst} noAi={!!sec} />
          </View>
          <IconButton icon="funnel-outline" label="怎麼排" size={22} color={sort === "new" ? c.textMuted : c.accent} onPress={() => void pickSort()} />
        </View>
      }
    >
      {sec ? null : <PushAsk />}
      {!h && fail ? (
        <ErrorView fail={fail} onRetry={() => void loadHome(key, true)} />
      ) : !h ? (
        <SkeletonRows count={7} />
      ) : (
        <View style={{ borderRadius: sp(16), borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, overflow: "hidden" }}>
          <List
            items={items}
            keyOf={(r) => ("peer" in r ? r.peer.id : `ai:${r.id}`)}
            rowHeight={ROW + 1}
            more={h.next ? () => void moreHome(key) : null}
            header={
              top ? (
                <>
                  <ConvRow row={top.hq} />
                  {top.box ? <RowFrame face={<Box />} name={HQ_BOX_NAME} text={top.box.text || "會員寫給寰宇總部的訊息都在這裡"} at={listTime(top.box.at)} unread={top.box.unread} href="/chat?as=sec" /> : null}
                  {top.helpers.map((x, i) => (
                    <HelperRow key={x.key} x={x} last={!items.length && i === top.helpers.length - 1} />
                  ))}
                </>
              ) : bots ? (
                bots.helpers.map((x, i) => <HelperRow key={x.key} x={x} last={!items.length && i === bots.helpers.length - 1} />)
              ) : h.desk ? (
                <DeskRow desk={h.desk} last={!items.length} />
              ) : null
            }
            empty={top || h.desk || bots?.helpers.length ? null : <EmptyState compact icon="chatbubbles-outline" title={sort === "unread" ? "都看完了" : tab === "friend" ? "還沒有好友" : "這裡還沒有人"} body={tab === "friend" ? "按右上角「加好友」，掃對方的條碼就可以開始聊" : undefined} />}
            footer={more ? <LoadingRow /> : null}
            render={(r, i) => ("peer" in r ? <ConvRow row={r} sec={sec} tools={!sec} last={i === items.length - 1} /> : <AiRow x={r} last={i === items.length - 1} />)}
          />
        </View>
      )}
      {finding ? <Search sec={sec} onClose={() => setFinding(false)} /> : null}
    </Screen>
  );
}
/** 「中心」最上面固定的那一列：管一個中心直接進去，管好幾個先選。 */
function DeskRow({ desk, last }: { desk: ChatDesk; last: boolean }) {
  const [open, setOpen] = useState(false);
  const one = desk.units.length === 1 ? desk.units[0]! : null;
  return (
    <>
      <RowFrame face={<Box />} name={CENTER_BOX_NAME} text={desk.text || "發給中心的會員，他們回覆的也在這裡"} at={listTime(desk.at)} unread={desk.unread} href={one ? `/chat?as=${asOfUnit(one.id)}` : undefined} onPress={one ? undefined : () => setOpen(true)} last={last} />
      {open ? <DeskSheet desk={desk} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
function Box() {
  const { sz } = useTheme();
  return <HqMark px={sz(52)} speaker />;
}
const EMPTY: Record<ChatHelper["key"], string> = { comment: "有人留言或回覆你，會在這裡告訴你", task: "報名結果、要你處理的事，會在這裡告訴你", line: "從官方 LINE 存好的連結、訂閱的頻道有新內容，都在這裡" };
function HelperRow({ x, last }: { x: ChatHelper; last?: boolean }) {
  return <RowFrame face={<Helper kind={x.key} />} name={x.name || HELPER_NAME[x.key]} text={x.text || EMPTY[x.key]} at={listTime(x.at)} unread={x.unread} href={helperPath(x.key)} last={last} />;
}
/** 我和「AI 某某」的問答：點進去只有自己問過的。和他本人的聊天是分開的兩個視窗。 */
function AiRow({ x, last }: { x: AskTalk; last: boolean }) {
  return <RowFrame face={<AiFace face={x.face} size={52} />} name={`AI ${x.face.name}`} tag="AI" text={x.text || "還沒問過，點進來就可以問"} at={listTime(x.at)} unread={0} href={askRoom(x.id)} last={last} />;
}
/** 還沒登入：照樣看得到聊天長什麼樣子，點哪裡都先去登入。 */
function Guest() {
  const { c, sp } = useTheme();
  return (
    <Screen root title="聊天" gap={14}>
      <LoginPrompt title="登入後就能和寰宇總部、中心夥伴聊天" />
      <View style={{ borderRadius: sp(16), borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, overflow: "hidden" }}>
        {NOTICE_HELPERS.map((k, i) => (
          <RowFrame key={k} face={<Helper kind={k} />} name={HELPER_NAME[k]} text={EMPTY[k]} at="" unread={0} href="/gate?back=%2Fchat" last={i === 2} />
        ))}
      </View>
    </Screen>
  );
}
