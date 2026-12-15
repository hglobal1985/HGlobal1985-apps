import { useModeProfile } from "@/lib/app-mode";
import { trackFeature } from "@/lib/feature-track";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, type Href } from "expo-router";
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Linking, Platform, Pressable, StyleSheet, View } from "react-native";
import { api, NOTICE_GROUPS, type HomeworkNotices, type Notice, type NoticeGroup, type NoticeType } from "@/api/client";
import { noticeTarget } from "@/features/format";
import { dayLabel, hhmm, useCentralReviews } from "@/features/notices/central-reviews";
import { NoticeSheet } from "@/features/notices/notice-sheet";
import { PushInvite } from "@/features/notices/push-invite";
import { TaskList, taskCount, useMyTasks } from "@/features/notices/task-list";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { ElderTabs } from "@/ui/elder-controls";
import { SegmentTabs } from "@/ui/segment-tabs";
import { AppText, GuestGate, Button, Card, EmptyState, ErrorView, LoadingView, Screen, UpgradingView } from "@/ui";
import { space } from "@/theme/tokens";
import { UI_SCALE } from "@/theme/ui-scale";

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
  invite: "people-outline",
  feedback: "chatbox-ellipses-outline",
};

/**
 * 通知頁（杜杜龍 2026-12-06 全面重新規劃）：三個分頁。
 * - 待辦：要你動手的事（補件、審核報名、中央申請、檢舉…），直接看資料現況，處理完自動消失。
 * - 通知：看看就好的消息，依「全部／報名／課程／成就／其他」分類、依今天／昨天／日期分組；課程與成就看到就算已讀。
 * - 繳作業：向寰宇繳作業系統即時讀這位會員的通知（不存副本）。
 */
export default function NoticesScreen() {
  const elder = useModeProfile().bigLayout; // 至尊模式：大字、不顯示分類、內文展開
  const { c } = useTheme();
  const { member, invalidate } = useSession();
  const { data, error, loading, reload } = useApi<Notice[]>(member ? "/notifications" : null);
  const tasks = useMyTasks();
  const central = useCentralReviews();
  const homeworkRes = useApi<HomeworkNotices>(member ? "/notifications/homework" : null);
  const homeworkList: Notice[] = (homeworkRes.data?.notices ?? []).map((n) => ({ ...n, type: "system", group: "other", count: 1 }));
  const homeworkUnread = homeworkList.filter((n) => !n.read).length;
  const unread = (data ?? []).filter((n) => !n.read).length;
  const todo = taskCount(tasks.data, central.data);

  type Tab = "task" | "notice" | "homework";
  const MODES: { key: Tab; label: string; count: number }[] = [
    { key: "task", label: "待辦", count: todo },
    { key: "notice", label: "通知", count: unread },
    { key: "homework", label: "繳作業", count: homeworkUnread },
  ];
  // 預設分頁只在第一次有資料時決定一次：有待辦就停在「待辦」，否則「通知」。之後資料重抓不再自動換分頁。
  const [picked, setPicked] = useState<Tab | null>(null);
  const autoTab = useRef<Tab | null>(null);
  if (!autoTab.current && tasks.data && data) autoTab.current = todo > 0 ? "task" : "notice";
  const mode: Tab = picked ?? autoTab.current ?? "notice";
  const [group, setGroup] = useState<NoticeGroup | "all">("all");

  const list = mode === "homework" ? homeworkList : (data ?? []).filter((n) => elder || group === "all" || n.group === group);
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
    if (mode === "homework") {
      if (!n.read) await api("POST", "/notifications/homework/read", { id: n.id }).catch(() => undefined);
      homeworkRes.reload();
      return;
    }
    if (!n.read) await api("POST", `/notifications/${n.id}/read`).catch(() => undefined);
    invalidate();
  };
  const markAll = async () => {
    if (mode === "homework") await api("POST", "/notifications/homework/read", {}).catch(() => undefined);
    else await api("POST", "/notifications/read-all").catch(() => undefined);
    invalidate();
    homeworkRes.reload();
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
    return mode === "notice" && (n.group === "course" || n.group === "achievement") ? (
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
  const groupUnread = (g: NoticeGroup | "all") => (data ?? []).filter((n) => !n.read && (g === "all" || n.group === g)).length;

  if (!member)
    return (
      <Screen>
        <GuestGate icon="notifications-outline" body="登入後可在這裡看到要處理的待辦，以及開課、報名結果等通知。" />
      </Screen>
    );
  return (
    <Screen
      title={elder ? undefined : "通知"}
      subtitle={elder ? undefined : [todo ? `${todo} 件待辦` : "", unread ? `${unread} 則未讀` : ""].filter(Boolean).join("・") || "沒有待辦，全部已讀"}
      right={
        elder ? undefined : (
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            {mode !== "task" && (mode === "homework" ? homeworkUnread : unread) ? <Button variant="ghost" label="全部已讀" onPress={markAll} /> : null}
            <Pressable accessibilityRole="button" accessibilityLabel="通知設定" onPress={() => router.push("/settings/notifications")} hitSlop={8} style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
              <Ionicons name="settings-outline" size={26} color={c.text} />
            </Pressable>
          </View>
        )
      }
    >
      {elder ? (
        <View style={{ marginBottom: space.sm }}>
          <ElderTabs tabs={MODES.map((m) => ({ key: m.key, label: m.label, count: m.count }))} value={mode} onChange={(k) => (trackFeature("notices_filter"), setPicked(k))} />
        </View>
      ) : (
        <View style={{ flexDirection: "row", gap: 8, marginBottom: space.sm }} accessibilityRole="radiogroup">
          {MODES.map((m) => {
            const on = mode === m.key;
            return (
              <Pressable
                key={m.key}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${m.label}${m.count ? `，${m.count}` : ""}`}
                onPress={() => (trackFeature("notices_filter"), setPicked(m.key))}
                style={{ flex: 1, minWidth: 0, minHeight: Math.round(44 * UI_SCALE), borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: on ? c.accent : c.surfaceMuted }}
              >
                <AppText variant="callout" numberOfLines={1} style={{ fontWeight: "800", color: on ? c.textOnAccent : c.text }}>
                  {m.label}
                </AppText>
                {m.count ? (
                  <View style={{ minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: on ? c.textOnAccent : c.dangerFill, alignItems: "center", justifyContent: "center" }}>
                    <AppText variant="caption" style={{ color: on ? c.accent : "#fff", fontWeight: "800", fontSize: 12, lineHeight: 15 }}>
                      {m.count > 99 ? "99+" : m.count}
                    </AppText>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      )}
      {/* 推播開啟引導（杜杜龍 2026-12-06 第 3 階段）：這支裝置還沒開手機通知時才出現。 */}
      <PushInvite />

      {mode === "task" ? (
        <>
          {tasks.loading && !tasks.data ? <LoadingView /> : null}
          {tasks.error && !tasks.data ? <ErrorView message={tasks.error} onRetry={tasks.reload} /> : null}
          <TaskList tasks={tasks.data} central={central.data} onCentralChanged={central.reload} onChanged={() => (tasks.reload(), invalidate())} />
        </>
      ) : null}

      {mode === "notice" ? (
        <>
          {error && !data ? <ErrorView message={error} onRetry={reload} /> : null}
          {loading && !data ? <LoadingView /> : null}
          {!elder ? (
            // 分類一列排完（杜杜龍 2026-12-08：原本的膠囊會折成兩行）。
            <View style={{ marginBottom: space.xs }}>
              <SegmentTabs
                options={NOTICE_GROUPS.map((g) => {
                  const n = groupUnread(g.key);
                  return { key: g.key, label: n ? `${g.label} ${n}` : g.label };
                })}
                value={group}
                onChange={(k) => (trackFeature("notices_filter"), setGroup(k))}
              />
            </View>
          ) : null}
          {data && !list.length ? <EmptyState icon="notifications-outline" title={group === "all" ? "目前沒有通知" : "這個分類目前沒有通知"} /> : null}
        </>
      ) : null}

      {mode === "homework" && homeworkRes.data && !homeworkRes.data.available ? <UpgradingView compact onRetry={homeworkRes.reload} /> : null}
      {mode === "homework" && homeworkRes.data?.available && !list.length ? <EmptyState icon="notifications-outline" title="繳作業目前沒有通知" /> : null}

      {mode !== "task"
        ? days.map((d) => (
            <View key={d.label} style={{ gap: 6, marginTop: space.md }}>
              <AppText variant="caption" tone="muted" style={{ fontWeight: "800", paddingHorizontal: space.xs }}>
                {d.label}
              </AppText>
              <Card style={{ padding: 0, gap: 0, overflow: "hidden" }}>{d.items.map(renderRow)}</Card>
            </View>
          ))
        : null}

      {preview ? (
        <NoticeSheet notice={preview} onClose={() => setPreview(null)} onOpen={preview.link ? () => (mode === "homework" ? openHomework(preview) : router.push(noticeTarget(preview.link) as Href)) : undefined} />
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
