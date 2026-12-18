import { useModeProfile } from "@/lib/app-mode";
import { trackFeature } from "@/lib/feature-track";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, type Href } from "expo-router";
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Linking, Platform, Pressable, StyleSheet, View } from "react-native";
import { api, NOTICE_GROUPS, type HomeworkNotices, type Notice, type NoticeGroup, type NoticeType } from "@/api/client";
import { noticeTarget } from "@/features/format";
import { CentralReviewList, dayLabel, hhmm, pendingCentral, useCentralReviews } from "@/features/notices/central-reviews";
import { NoticeSheet } from "@/features/notices/notice-sheet";
import { PushInvite } from "@/features/notices/push-invite";
import { TaskList, taskCount, useMyTasks } from "@/features/notices/task-list";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { SegmentTabs } from "@/ui/segment-tabs";
import { AppText, GuestGate, Card, EmptyState, ErrorView, LoadingView, Screen } from "@/ui";
import { space } from "@/theme/tokens";

/** 每種通知的圖示。 */
const ICON: Record<NoticeType, ComponentProps<typeof Ionicons>["name"]> = {
  order: "receipt-outline",
  order_msg: "chatbubble-ellipses-outline",
  pay_remind: "wallet-outline",
  schedule_remind: "calendar-outline",
  enroll: "person-add-outline",
  apply: "ribbon-outline",
  role: "id-card-outline",
  course_new: "sparkles-outline",
  course_update: "play-circle-outline",
  broadcast: "megaphone-outline",
  reminder: "alarm-outline",
  badge: "trophy-outline",
  recipe: "restaurant-outline",
  system: "notifications-outline",
  task: "checkbox-outline",
  comment: "chatbubbles-outline",
  locker_comment: "file-tray-full-outline",
  channel_new: "notifications-outline",
  invite: "people-outline",
  feedback: "chatbox-ellipses-outline",
};

/**
 * 通知頁（杜杜龍 2026-12-06 全面重新規劃；2026-12-15 簡化）：
 * - 不再有「通知」大標題、未讀統計，也不再分「待辦／通知／繳作業」三個分頁：待辦（要你動手的事，處理完自動消失）放最上面，
 *   下面接著所有通知；繳作業系統的通知併進同一份清單（歸在「其他」）。
 * - 通知依「全部／報名／課程／成就／其他」分類、依今天／昨天／日期分組；課程與成就看到就算已讀。
 * - 通知設定的齒輪移到「設定 › 帳號 › 通知設定」。
 */
export default function NoticesScreen({ top }: { /** 聊天頁把上方工具列與分類膠囊放進來（通知現在是聊天頁的「系統」分類，杜杜龍 2026-12-18）。 */ top?: ReactNode } = {}) {
  const elder = useModeProfile().bigLayout; // 至尊模式：大字、不顯示分類、內文展開
  const { c } = useTheme();
  const { member, invalidate } = useSession();
  const { data, error, loading, reload } = useApi<Notice[]>(member ? "/notifications" : null);
  const tasks = useMyTasks();
  const central = useCentralReviews();
  const homeworkRes = useApi<HomeworkNotices>(member ? "/notifications/homework" : null);
  const homeworkList: Notice[] = (homeworkRes.data?.notices ?? []).map((n) => ({ ...n, id: `hw:${n.id}`, type: "system", group: "other", count: 1 }));
  const isHw = (n: Notice) => n.id.startsWith("hw:");
  const hwId = (n: Notice) => n.id.slice(3);
  const all = [...(data ?? []), ...homeworkList].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const todo = taskCount(tasks.data, central.data);
  // 「審核」標籤（杜杜龍 2026-12-16）：和其他分類並排，不另設區塊；有沒有待審申請都顯示，裡面是中央申請（審核人員）與已處理紀錄（每位會員都能查自己的）。
  const [group, setGroup] = useState<NoticeGroup | "all" | "review">("all");
  const reviewing = group === "review";
  const pendingReviews = central.data?.available ? pendingCentral(central.data).length : 0;

  const list = reviewing ? [] : all.filter((n) => elder || group === "all" || n.group === group);
  // 課程、成就類：畫面上看得到就自動標為已讀，不必逐則點開（杜杜龍 2026-11-24／11-25 沿用）。
  const seen = useRef(new Set<string>());
  const flush = useRef<ReturnType<typeof setTimeout> | null>(null);
  const markSeen = (n: Notice) => {
    if (n.read || seen.current.has(n.id)) return;
    seen.current.add(n.id);
    api("POST", `/notifications/${n.id}/read`).catch(() => undefined);
    if (flush.current) clearTimeout(flush.current);
    flush.current = setTimeout(invalidate, 500);
  };
  // 點一則通知：先標為已讀並彈出完整內容，再由「前往查看」（或往上拉到最高處）進入對應頁面。
  const [preview, setPreview] = useState<Notice | null>(null);
  const open = async (n: Notice) => {
    setPreview(n);
    if (isHw(n)) {
      if (!n.read) await api("POST", "/notifications/homework/read", { id: hwId(n) }).catch(() => undefined);
      homeworkRes.reload();
      return;
    }
    if (!n.read) await api("POST", `/notifications/${n.id}/read`).catch(() => undefined);
    invalidate();
  };
  const openHomework = (n: Notice) => {
    const url = `${homeworkRes.data?.origin ?? "https://homework.hglobal1985.com"}${n.link}`;
    if (Platform.OS === "web") window.open(url, "_blank", "noopener");
    else void Linking.openURL(url);
  };

  // 排版（杜杜龍 2026-12-08 優化）：時間放在標題同一行右邊、未讀紅點貼在圖示右上角、同一天的通知之間用細線分隔，一則通知更矮、一屏看得更多。
  const renderRow = (n: Notice, i: number) => {
    const row = (
      <Pressable
        key={n.id}
        accessibilityRole="button"
        accessibilityLabel={`${n.title}${n.read ? "" : "，未讀"}`}
        onPress={() => open(n)}
        style={({ pressed }) => [{ flexDirection: "row", alignItems: "flex-start", gap: 12, paddingVertical: 12, paddingHorizontal: space.md, opacity: pressed ? 0.7 : 1 }, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }]}
      >
        <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: n.read ? c.surfaceMuted : c.accentSoft }}>
          <Ionicons name={ICON[n.type] ?? "notifications-outline"} size={20} color={n.read ? c.textMuted : c.accentText} />
          {!n.read ? <View style={{ position: "absolute", top: -1, right: -1, width: 12, height: 12, borderRadius: 6, backgroundColor: c.dangerFill, borderWidth: 2, borderColor: c.surface }} /> : null}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
            <AppText variant="body" numberOfLines={elder ? undefined : 2} style={{ flex: 1, minWidth: 0, fontWeight: n.read ? "600" : "800", color: n.read ? c.textMuted : c.text }}>
              {n.title}
            </AppText>
            <AppText variant="caption" tone="muted" style={{ marginTop: 2 }}>
              {hhmm(n.createdAt)}
            </AppText>
          </View>
          {n.body ? (
            <AppText variant="caption" tone="muted" numberOfLines={elder ? undefined : 2}>
              {n.body}
            </AppText>
          ) : null}
        </View>
      </Pressable>
    );
    return !isHw(n) && (n.group === "course" || n.group === "achievement") ? (
      <SeenRow key={n.id} onSeen={() => markSeen(n)}>
        {row}
      </SeenRow>
    ) : (
      row
    );
  };
  // 依日期分組（今天／昨天／月/日），每組一張卡片。
  const days: { label: string; items: Notice[] }[] = [];
  for (const n of list) {
    const label = dayLabel(n.createdAt);
    const last = days.at(-1);
    if (last && last.label === label) last.items.push(n);
    else days.push({ label, items: [n] });
  }
  const groupUnread = (g: NoticeGroup | "all") => all.filter((n) => !n.read && (g === "all" || n.group === g)).length;

  if (!member)
    return (
      <Screen top={top}>
        <GuestGate icon="notifications-outline" body="登入後可在這裡看到要處理的待辦，以及開課、報名結果等通知。" />
      </Screen>
    );
  return (
    <Screen top={top}>
      {/* 推播開啟引導（杜杜龍 2026-12-06 第 3 階段）：這支裝置還沒開手機通知時才出現。 */}
      <PushInvite />

      {/* 待辦（要你動手的事）放最上面；沒有待辦就不佔位置（杜杜龍 2026-12-15 待辦與通知合併）。 */}
      {tasks.error && !tasks.data ? <ErrorView message={tasks.error} onRetry={tasks.reload} /> : null}
      {todo && !reviewing ? <TaskList tasks={tasks.data} central={central.data} onCentralChanged={central.reload} onChanged={() => (tasks.reload(), invalidate())} /> : null}

      {error && !data ? <ErrorView message={error} onRetry={reload} /> : null}
      {loading && !data ? <LoadingView /> : null}
      {!elder ? (
        // 分類一列排完（杜杜龍 2026-12-08：原本的膠囊會折成兩行）。
        <View style={{ marginTop: todo && !reviewing ? space.md : 0 }}>
          <SegmentTabs<NoticeGroup | "all" | "review">
            options={[
              ...NOTICE_GROUPS.map((g) => {
                const n = groupUnread(g.key);
                return { key: g.key, label: n ? `${g.label} ${n}` : g.label };
              }),
              { key: "review" as const, label: pendingReviews ? `審核 ${pendingReviews}` : "審核" },
            ]}
            value={group}
            onChange={(k) => (trackFeature("notices_filter"), setGroup(k))}
          />
        </View>
      ) : null}
      {/* 「全部已讀」鈕已移除（杜杜龍 2026-12-16）：點開每則通知才算讀過。 */}
      {reviewing ? (
        <View style={{ marginTop: space.md }}>
          <CentralReviewList data={central.data ?? { available: false, scope: null, reviews: [] }} onChanged={() => (central.reload(), invalidate())} />
        </View>
      ) : null}
      {data && !list.length && !todo && !reviewing ? <EmptyState icon="notifications-outline" title={group === "all" ? "目前沒有待辦和通知" : "這個分類目前沒有通知"} /> : null}
      {data && !list.length && todo && group !== "all" && !reviewing ? <EmptyState icon="notifications-outline" title="這個分類目前沒有通知" /> : null}

      {days.map((d) => (
        <View key={d.label} style={{ gap: 6, marginTop: space.md }}>
          <AppText variant="caption" tone="muted" style={{ fontWeight: "800", paddingHorizontal: space.xs }}>
            {d.label}
          </AppText>
          <Card style={{ padding: 0, gap: 0, overflow: "hidden" }}>{d.items.map(renderRow)}</Card>
        </View>
      ))}

      {preview ? (
        <NoticeSheet notice={preview} onClose={() => setPreview(null)} onOpen={preview.link ? () => (isHw(preview) ? openHomework(preview) : router.push(noticeTarget(preview.link) as Href)) : undefined} />
      ) : null}
    </Screen>
  );
}

/** 這一列出現在畫面上（網頁用 IntersectionObserver；App 沒有觀察器就開啟後 1 秒視為看到）就呼叫 onSeen。 */
function SeenRow({ onSeen, children }: { onSeen: () => void; children: ReactNode }) {
  const ref = useRef<unknown>(null);
  const cb = useRef(onSeen);
  cb.current = onSeen;
  useEffect(() => {
    const el = ref.current as Element | null;
    if (Platform.OS === "web" && el && typeof IntersectionObserver !== "undefined") {
      const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && (cb.current(), io.disconnect()), { threshold: 0.5 });
      io.observe(el);
      return () => io.disconnect();
    }
    const t = setTimeout(() => cb.current(), 1000);
    return () => clearTimeout(t);
  }, []);
  return <View ref={(r: unknown) => { ref.current = r; }}>{children}</View>;
}
