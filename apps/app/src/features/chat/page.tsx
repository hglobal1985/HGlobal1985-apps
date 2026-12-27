/** 聊天首頁：寰宇總部、AI助理、釘選的、每一個對話。/chat?tab=notices＝通知，/chat?as=sec＝總部信箱（秘書）。 */
import { useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { go, useStay } from "@kit/layers";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { choiceSheet, EmptyState, ErrorView, IconButton, lazyPage, lazyPart, List, LoadingRow, LoginPrompt, Screen, SkeletonRows, TopBarButton } from "@kit/ui";
import { HELPER_NAME, HQ_BOX_NAME, type BcAccess, type ChatHelper, type ChatRow, type ChatSort, type ChatTab } from "@shared/chat.ts";
import { useAgain, useAway } from "@/shell/again.ts";
import { still } from "@/shell/still.ts";
import { Bell } from "@/shell/tab-right.tsx";
import { listTime } from "./core.ts";
import { Helper, Round } from "./face.tsx";
import { homeKey, loadHome, moreHome, useHome } from "./home-store.ts";
import { ConvRow, ROW, RowFrame } from "./row.tsx";
import { Tabs } from "./tabs.tsx";

const Notices = lazyPage(() => import("@/features/notices/page"));
const Search = lazyPart(() => import("./search"));
const TagSheet = lazyPart(() => import("./tag-sheet"));
const PushAsk = lazyPart(() => import("@/features/notices/push-ask"));

export default still(function ChatPage() {
  const q = useLocalSearchParams<{ tab?: string; as?: string; helper?: string }>();
  const { state, viewAs } = useSession();
  const inside = q.tab === "notices" || q.as === "sec";
  useAway("chat", inside);
  useAgain("chat", () => inside && go("/chat", "back"));
  if (q.tab === "notices") return <Notices helper={q.helper} />;
  if (state === "guest") return <Guest />;
  if (viewAs)
    return (
      <Screen root title="聊天">
        <EmptyState icon="lock-closed-outline" title="聊天內容只有本人看得到" body="用別人的身分看畫面時，不會顯示他的聊天。" />
      </Screen>
    );
  return <Home sec={q.as === "sec"} key={q.as === "sec" ? "sec" : "me"} />;
});
const SORTS: { key: ChatSort; label: string }[] = [
  { key: "new", label: "依時間排序（最新的在上面）" },
  { key: "old", label: "依時間排序（最舊的在上面）" },
  { key: "unread", label: "只看未讀" },
  { key: "read", label: "只看已讀" },
];
/** 總部信箱：每一列還會標「對方已讀、未讀」，這裡說清楚是「我們」看過了沒。 */
const SEC: Partial<Record<ChatSort, string>> = { unread: "只看寫來還沒看的", read: "只看不用處理的" };
function Home({ sec }: { sec: boolean }) {
  const { c, sp } = useTheme();
  const [tab, setTab] = useStay<ChatTab>("tab", "all");
  const [sort, setSort] = useStay<ChatSort>("sort", "new");
  const [finding, setFinding] = useState(false);
  const [held, setHeld] = useState<ChatRow | null>(null);
  const key = homeKey(sec ? "sec" : "me", tab, sort);
  const { h, fail, more } = useHome(key);
  const onLong = useCallback((r: ChatRow) => setHeld(r), []);
  const top = tab === "all" && sort === "new" ? h?.top : null;
  const pins = h?.pins ?? [];
  const items = h ? [...pins, ...h.items] : [];
  const pickSort = async () => {
    const k = await choiceSheet({ title: "怎麼排", options: SORTS.map((s) => ({ ...s, label: (sec && SEC[s.key]) || s.label, selected: s.key === sort })) });
    if (k) setSort(k as ChatSort);
  };
  return (
    <Screen
      root={!sec}
      up="/chat"
      title={sec ? HQ_BOX_NAME : "聊天"}
      subtitle={sec ? "會員寫來的，和每一位看過最新訊息了沒" : undefined}
      gap={12}
      right={
        <>
          {sec ? null : <Send />}
          {sec ? null : <TopBarButton icon="person-add-outline" label="加好友" tone="text" href="/chat/add" />}
          {/* 搜尋和鈴鐺的位置要和伺服器先畫的外框（stage/view/frame.ts）一樣，換手時才不會跳。 */}
          <TopBarButton icon="search" label="搜尋聊天" tone="text" onPress={() => setFinding(true)} />
          {sec ? null : <Bell />}
        </>
      }
      top={
        <View style={{ flexDirection: "row", alignItems: "center", gap: sp(2) }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Tabs value={tab} onChange={setTab} unread={h?.unread} amgFirst={h?.top?.amgFirst} />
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
            keyOf={(r) => r.peer.id}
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
              ) : null
            }
            empty={top ? null : <EmptyState compact icon="chatbubbles-outline" title={sort === "unread" ? "都看完了" : tab === "friend" ? "還沒有好友" : "這裡還沒有人"} body={tab === "friend" ? "按右上角「加好友」，掃對方的條碼就可以開始聊" : undefined} />}
            footer={more ? <LoadingRow /> : null}
            render={(r, i) => <ConvRow row={r} sec={sec} onLong={sec ? undefined : onLong} last={i === items.length - 1} />}
          />
        </View>
      )}
      {finding ? <Search sec={sec} onClose={() => setFinding(false)} /> : null}
      {held ? <TagSheet row={held} onClose={() => setHeld(null)} /> : null}
    </Screen>
  );
}
/** 群發：有中心職務的人才看得到這一顆。 */
function Send() {
  const { data } = useApi<BcAccess>("/chat/broadcast/access", { fresh: 600 });
  return data?.senders.length ? <TopBarButton icon="megaphone-outline" label="群發訊息" tone="text" href="/chat/broadcast" /> : null;
}
function Box() {
  const { sz } = useTheme();
  return <Round icon="megaphone" px={sz(52)} />;
}
const EMPTY: Record<ChatHelper["key"], string> = { comment: "有人留言或回覆你，會在這裡告訴你", task: "報名結果、要你處理的事，會在這裡告訴你", line: "從官方 LINE 存好的連結都在這裡" };
function HelperRow({ x, last }: { x: ChatHelper; last?: boolean }) {
  return <RowFrame face={<Helper kind={x.key} />} name={x.name || HELPER_NAME[x.key]} text={x.text || EMPTY[x.key]} at={listTime(x.at)} unread={x.unread} href={x.key === "line" ? "/chat/line" : `/chat?tab=notices&helper=${x.key}`} last={last} />;
}
/** 還沒登入：照樣看得到聊天長什麼樣子，點哪裡都先去登入。 */
function Guest() {
  const { c, sp } = useTheme();
  return (
    <Screen root title="聊天" gap={14}>
      <LoginPrompt title="登入後就能和寰宇總部、中心夥伴聊天" />
      <View style={{ borderRadius: sp(16), borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, overflow: "hidden" }}>
        {(["comment", "task", "line"] as const).map((k, i) => (
          <RowFrame key={k} face={<Helper kind={k} />} name={HELPER_NAME[k]} text={EMPTY[k]} at="" unread={0} href="/gate?back=%2Fchat" last={i === 2} />
        ))}
      </View>
    </Screen>
  );
}
