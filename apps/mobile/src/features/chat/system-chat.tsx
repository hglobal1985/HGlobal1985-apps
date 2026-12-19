import { router, type Href } from "expo-router";
import { Fragment, useEffect, useRef, useState, type ElementRef, type ReactNode } from "react";
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, isCommentNotice, type HomeworkNotices, type Notice } from "@/api/client";
import { noticeTarget } from "@/features/format";
import { CentralReviewList, pendingCentral, useCentralChatItems, useCentralReviews } from "@/features/notices/central-reviews";
import { ReviewCard, TaskList, taskCount, useMyTasks } from "@/features/notices/task-list";
import { useModeProfile } from "@/lib/app-mode";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { ErrorView, LoadingView } from "@/ui";
import { NO_PULL } from "@/ui/screen";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { clockLabel, dayKey, dayLabel, useChatColors } from "./chat-ui";
import { RoleAvatar } from "./role-avatars";
import { useReadOnlyMsgMenu } from "./chat-msg-menu";
import { CHAT_MSGS_ID, useNoBrowserLongPress } from "./chat-no-select";
import { countWord, DateJumpSheet, FindBar, Hl, useLocalFind, useRowScroll } from "./chat-find";

/**
 * 聊天頁的「系統」分類（杜杜龍 2026-12-18，取代原本的通知頁卡片介面）：
 * 畫面和真人聊天室一模一樣——想像有一位叫「系統」的人在跟你對話：每一則通知＝他傳來的一個泡泡（在左邊、旁邊是時間），
 * 依日期分隔、最新的在最下面（杜杜龍 2026-12-18 更正：系統、留言、LINE助理都和真人聊天室一樣最新在下），深色模式配色也跟聊天室同一份（useChatColors）。
 * - 不再有「點開看詳細」的面板：內容直接完整顯示在泡泡裡；有對應頁面的通知，泡泡最後一行是「前往查看」，點泡泡直接過去。
 * - 不再分「全部／報名／課程／成就／其他／審核」：全部混在一起。打開這一頁＝全部已讀（和聊天室一樣）。
 * - 不分「待處理／已處理」（杜杜龍 2026-12-19）：中央申請（獎銜、教育中心）待審核的照申請時間、已處理的照處理時間，和其他通知一起照時間排（useCentralChatItems）；
 *   報名審核卡片照報名時間排進對話（審核完自動消失）；其他待辦（留言檢舉、食譜投稿）放在最下面，處理完自動消失。
 * - 系統不能回覆，所以下方沒有輸入列。
 * - 「留言」分類（kind="comment"，杜杜龍 2026-12-18）用同一個畫面：只集中顯示留言類的通知（有人回覆、@ 標記、在你的檔案留言…），
 *   這幾種不會在「系統」分類重複出現；一樣不能回覆、打開＝已讀。待辦與審核紀錄只在「系統」。
 */
export function SystemChat({ kind, top, banner, find = null }: { /** system＝系統通知；comment＝留言類通知。 */ kind: "system" | "comment"; /** 聊天頁上方的工具列與分類膠囊。 */ top: ReactNode; /** 開啟手機通知的提醒（聊天頁共用）。 */ banner?: ReactNode; /** 放大鏡搜尋中的文字（null＝沒在搜尋；杜杜龍 2026-12-18）。 */ find?: string | null }) {
  const { c } = useTheme();
  const cc = useChatColors();
  const insets = useSafeAreaInsets();
  const big = useModeProfile().bigLayout; // 至尊模式：字放大
  const fs = big ? 20 : 16;
  const { invalidate } = useSession();
  const { data, error, loading, reload } = useApi<Notice[]>("/notifications");
  const sys = kind === "system";
  const who = sys ? "AI助理(系統功能)" : "AI助理(網友留言)";
  const tasks = useMyTasks();
  const central = useCentralReviews();
  const hw = useApi<HomeworkNotices>("/notifications/homework");
  const isHw = (n: Notice) => n.id.startsWith("hw:");
  const hwList: Notice[] = (hw.data?.notices ?? []).map((n) => ({ ...n, id: `hw:${n.id}`, type: "system", group: "other", count: 1 }));
  // 舊的在上、最新的在下（和聊天室一樣）。
  const all = [...(data ?? []).filter((n) => isCommentNotice(n) !== sys), ...(sys ? hwList : [])].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  // 中央申請（待審核＋已處理）和其他通知一起照時間排，不分「待處理／已處理」（杜杜龍 2026-12-19）。
  const cr = useCentralChatItems(sys ? central.data : null, () => (central.reload(), invalidate()), fs);
  // 報名審核卡片也照「報名時間」排進對話（杜杜龍 2026-12-19）：審核完自動消失。
  const reviews = sys ? (tasks.data?.reviews ?? []) : [];
  const reviewItems = reviews.map((o) => ({
    key: `rv:${o.id}`,
    at: o.createdAt,
    node: (
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 6, marginTop: 6, paddingHorizontal: 10 }}>
        <View style={{ width: 36, alignSelf: "flex-start" }}><RoleAvatar kind="system" size={36} /></View>
        <View style={{ maxWidth: "82%", flexShrink: 1 }}><ReviewCard o={o} onChanged={() => (tasks.reload(), invalidate())} /></View>
        <Text style={{ fontSize: 11, color: cc.meta, paddingBottom: 2 }}>{clockLabel(o.createdAt)}</Text>
      </View>
    ),
  }));
  // 其他待辦（留言檢舉、食譜投稿…）沒有併進時間軸，仍放在最下面（最新的位置）。
  const todo = sys ? taskCount(tasks.data, central.data) - (central.data?.available ? pendingCentral(central.data).length : 0) - reviews.length : 0;
  type Entry = { key: string; at: string; n?: Notice; node?: ReactNode };
  const timeline: Entry[] = [...all.map((n) => ({ key: n.id, at: n.createdAt, n })), ...(sys ? [...cr.items, ...reviewItems] : [])].sort((a, b) => a.at.localeCompare(b.at));
  const [history, setHistory] = useState(false);

  // 打開這一頁＝全部已讀（和打開聊天室一樣）；每種只送一次。
  const sent = useRef({ main: false, hw: false });
  useEffect(() => {
    const unread = (data ?? []).filter((n) => !n.read && isCommentNotice(n) !== sys);
    if (sent.current.main || !unread.length) return;
    sent.current.main = true;
    // 只把這個分類看得到的標成已讀（另一個分類的不動）。
    Promise.all(unread.map((n) => api("POST", `/notifications/${n.id}/read`).catch(() => undefined))).then(invalidate, () => undefined);
  }, [data, invalidate, sys]);
  useEffect(() => {
    if (sys && !sent.current.hw && hw.data?.notices.some((n) => !n.read)) {
      sent.current.hw = true;
      api("POST", "/notifications/homework/read", {}).then(invalidate).catch(() => undefined);
    }
  }, [hw.data, invalidate, sys]);

  // 最新的在最下面：內容變長時，如果原本就在底部（或第一次載入）就捲到最底。
  const scroller = useRef<ElementRef<typeof ScrollView>>(null);
  const stick = useRef(true);
  // 放大鏡：只在這一位 AI助理的訊息裡找（標題＋內容），下方換成 ︿﹀、第幾筆、日曆。
  const { place, go: goRow } = useRowScroll(scroller as never);
  const lf = useLocalFind(all.map((n) => ({ key: n.id, text: `${n.title}\n${n.body ?? ""}`, at: n.createdAt })), find, goRow, stick);
  const [dateSheet, setDateSheet] = useState(false);

  // 長按＝和真人聊天室同一個選單（共用 useReadOnlyMsgMenu，杜杜龍 2026-12-18）；分享的網址＝這則「前往查看」的網址。
  const mm = useReadOnlyMsgMenu(`這是${who}自動傳來的通知，不能回覆`);
  useNoBrowserLongPress();
  const site = Platform.OS === "web" && typeof location !== "undefined" ? location.origin : "https://learn.hglobal1985.com";
  const urlOf = (n: Notice) => (!n.link ? undefined : isHw(n) ? `${hw.data?.origin ?? "https://homework.hglobal1985.com"}${n.link}` : `${site}${noticeTarget(n.link)}`);
  const go = (n: Notice) => {
    if (!n.link) return;
    if (isHw(n)) {
      const url = `${hw.data?.origin ?? "https://homework.hglobal1985.com"}${n.link}`;
      if (Platform.OS === "web") window.open(url, "_blank", "noopener");
      else void Linking.openURL(url);
      return;
    }
    router.push(noticeTarget(n.link) as Href);
  };
  const chip = (label: string) => (
    <View style={{ alignSelf: "center", marginTop: 12, marginBottom: 4, paddingHorizontal: 12, paddingVertical: 3, borderRadius: 12, backgroundColor: cc.chip }}>
      <Text style={{ color: "#FFFFFF", fontSize: 12 }}>{label}</Text>
    </View>
  );
  const avatar = (show: boolean) => <View style={{ width: 36, alignSelf: "flex-start" }}>{show ? <RoleAvatar kind={sys ? "system" : "comment"} size={36} /> : null}</View>;
  const bubbleStyle = { maxWidth: "72%" as const, paddingHorizontal: 13, paddingVertical: 8, borderRadius: 18, backgroundColor: cc.theirs, gap: 2 };

  return (
    <View style={{ flex: 1, backgroundColor: cc.room }} {...NO_PULL}>
      <View style={[styles.top, { backgroundColor: c.background, borderBottomColor: c.border, paddingTop: insets.top + space.sm }]}>{top}</View>
      <ScrollView
        ref={scroller}
        nativeID={CHAT_MSGS_ID}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingVertical: space.md }}
        scrollEventThrottle={100}
        onScroll={(e) => {
          const n = e.nativeEvent;
          stick.current = n.contentOffset.y + n.layoutMeasurement.height >= n.contentSize.height - 80;
        }}
        onContentSizeChange={() => stick.current && scroller.current?.scrollToEnd({ animated: false })}
      >
        {banner}
        {sys ? (
        <Pressable accessibilityRole="button" accessibilityLabel="看審核紀錄" onPress={() => setHistory(true)} hitSlop={10} style={{ alignSelf: "center", marginTop: 8, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 14, backgroundColor: cc.chip }}>
          <Text style={{ color: "#FFFFFF", fontSize: 13 }}>審核紀錄</Text>
        </Pressable>
        ) : null}
        {error && !data ? <ErrorView message={error} onRetry={reload} /> : null}
        {loading && !data ? <LoadingView /> : null}
        {data && !timeline.length && !todo ? (
          <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 6, paddingHorizontal: 10, marginTop: 12 }}>
            {avatar(true)}
            <View style={bubbleStyle}>
              <Text style={{ fontSize: fs, lineHeight: fs + 6, color: cc.ink }}>{sys ? "目前沒有新的通知。有報名結果、開課提醒、要你處理的事，我會在這裡告訴你。" : "目前沒有留言通知。有人回覆你的留言、標記你，或在你的檔案留言，都會集中在這裡。"}</Text>
            </View>
          </View>
        ) : null}
        {timeline.map((e, i) => {
          const prev = timeline[i - 1];
          const newDay = !prev || dayKey(prev.at) !== dayKey(e.at);
          const n = e.n;
          if (!n) return <Fragment key={e.key}>{newDay ? chip(dayLabel(e.at)) : null}{e.node}</Fragment>;
          const prevSame = !!prev?.n && !newDay;
          return (
            <Fragment key={n.id}>
              {newDay ? chip(dayLabel(n.createdAt)) : null}
              {mm.wrap(n.id, [n.title, n.body].filter(Boolean).join("\n"), urlOf(n), (onLong) => (
                <View onLayout={place(n.id)} style={{ flexDirection: "row", alignItems: "flex-end", gap: 6, paddingHorizontal: 10, marginTop: 6 }}>
                  {avatar(!prevSame)}
                  <Pressable accessibilityRole={n.link ? "button" : "text"} accessibilityLabel={`${who}：${n.title}${n.link ? "，按一下前往查看" : ""}`} onPress={() => go(n)} onLongPress={onLong} disabled={!onLong} delayLongPress={400} style={({ pressed }) => [bubbleStyle, { opacity: pressed ? 0.7 : 1 }]}>
                    <Text style={{ fontSize: fs, lineHeight: fs + 6, fontWeight: "700", color: cc.ink }}>{lf.k ? <Hl text={n.title} q={lf.k} cur={lf.curIn(n.id)} /> : n.title}</Text>
                    {n.body ? <Text style={{ fontSize: fs - 1, lineHeight: fs + 5, color: cc.ink }}>{lf.k ? <Hl text={n.body} q={lf.k} cur={lf.curIn(n.id, countWord(`${n.title}\n`, lf.k))} /> : n.body}</Text> : null}
                    {n.link ? <Text style={{ fontSize: fs - 2, lineHeight: fs + 4, color: cc.link, fontWeight: "600" }}>前往查看 ›</Text> : null}
                  </Pressable>
                  <Text style={{ fontSize: 11, color: cc.meta, paddingBottom: 2 }}>{clockLabel(n.createdAt)}</Text>
                </View>
              ))}
            </Fragment>
          );
        })}
        {/* 待辦（要你動手的事）：排在最下面＝最新的位置；處理完自動消失。 */}
        {tasks.error && !tasks.data ? <ErrorView message={tasks.error} onRetry={tasks.reload} /> : null}
        {/* 其他待辦（留言檢舉、食譜投稿等）：放在最下面＝最新的位置；處理完自動消失。不再加「待處理」分段標題（杜杜龍 2026-12-19）。 */}
        {todo > 0 ? (
          <>
            <View style={{ paddingHorizontal: 10, marginTop: 8 }}>
              <TaskList chat={{ fs }} tasks={tasks.data} central={central.data} onCentralChanged={central.reload} onChanged={() => (tasks.reload(), invalidate())} />
            </View>
          </>
        ) : null}
      </ScrollView>
      {mm.selecting ? mm.bar : find != null ? (
        <FindBar pos={lf.pos} total={lf.total} onOlder={() => lf.hop(1)} onNewer={() => lf.hop(-1)} onDate={() => setDateSheet(true)} />
      ) : (
      <View style={{ paddingVertical: 10, alignItems: "center", backgroundColor: cc.bar }}>
        <Text style={{ fontSize: 13, color: cc.hint }}>{sys ? "這是系統通知，不能回覆" : "這裡集中顯示留言通知，不能回覆；要回覆請按「前往查看」"}</Text>
      </View>
      )}
      {dateSheet ? <DateJumpSheet onClose={() => setDateSheet(false)} onPick={lf.toDate} /> : null}
      {mm.menu}
      {cr.sheet}
      {history ? (
        <BottomSheet onClose={() => setHistory(false)}>
          <SheetScroll>
            <CentralReviewList data={central.data ?? { available: false, scope: null, reviews: [] }} onChanged={() => (central.reload(), invalidate())} />
          </SheetScroll>
        </BottomSheet>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { paddingBottom: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, zIndex: 5 },
});
