/** 通知（/chat?tab=notices）。上方鈴鐺進來＝全部、新的在上面；從聊天首頁的 AI助理進來＝像對話一樣、新的在下面。 */
import { useEffect, useMemo, useRef } from "react";
import { View } from "react-native";
import { api, useApi, useMore } from "@kit/data";
import { openOutside } from "@kit/layers";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { EmptyState, ErrorLine, ErrorView, Icon, List, LoadingRow, LoginPrompt, Press, Screen, SkeletonRows, Text, TopBarButton, type IconName } from "@kit/ui";
import type { HomeworkNotices, NoticeItem, NoticePage } from "@shared/talk.ts";
import { clockText, dayText } from "@/features/chat/core.ts";
import { setCounts } from "@/features/chat/counts.ts";
import { HelperFrame, type Said } from "@/features/chat/helper-frame.tsx";
import { tellHelper } from "@/features/chat/home-store.ts";
import { TodoCards, useTodos } from "./todos.tsx";

type Kind = "comment" | "task";
export default function Notices({ helper }: { helper?: string }) {
  const { state, viewAs } = useSession();
  if (state === "guest" || viewAs)
    return (
      <Screen title="通知" up="/chat">
        {viewAs ? <EmptyState icon="lock-closed-outline" title="通知只有本人看得到" body="用別人的身分看畫面時，不會顯示他的通知。" /> : <LoginPrompt title="登入後就能收到通知" />}
      </Screen>
    );
  return helper === "comment" || helper === "task" ? <Talk kind={helper} /> : <All />;
}
/** 看得到的就算看過了：畫面上的紅點留著（知道哪些是新的），外面的數字馬上變。 */
function useSeen(items: NoticeItem[], done?: () => void): void {
  const sent = useRef(new Set<string>());
  useEffect(() => {
    const ids = items.filter((x) => !x.read && !sent.current.has(x.id)).map((x) => x.id);
    if (!ids.length) return;
    const t = setTimeout(() => {
      for (const id of ids) sent.current.add(id);
      api<{ unread: number }>("POST", "/notices/read", { ids }).then(
        (r) => {
          setCounts({ n: r.unread });
          done?.();
        },
        () => ids.forEach((id) => sent.current.delete(id)),
      );
    }, 900);
    return () => clearTimeout(t);
  }, [items, done]);
}
type Row = { key: string; at: string; title: string; body: string; icon: string; read: boolean; href?: string; out?: string; from?: string };
function All() {
  const { c, sp } = useTheme();
  const todos = useTodos();
  const { items, first, more, loadingMore, fail, loading, reload } = useMore<NoticeItem, NoticePage>("/notices", { fresh: 5 });
  // 繳作業系統的通知：讀不到時只說一句，不可以讓整頁失敗。
  const { data: hw } = useApi<HomeworkNotices>("/notices/homework", { fresh: 60 });
  useSeen(items);
  useEffect(() => {
    if (hw?.items.some((x) => !x.read)) void api("POST", "/notices/homework/read").catch(() => undefined);
  }, [hw]);
  const rows = useMemo<Row[]>(() => {
    const own: Row[] = items.map((x) => ({ key: x.id, at: x.at, title: x.title, body: x.body, icon: x.icon, read: x.read, href: x.link || undefined }));
    const from = more ? own.at(-1)?.at : "";
    const other: Row[] = (hw?.items ?? []).filter((x) => x.at >= (from ?? "")).map((x) => ({ key: `hw${x.id}`, at: x.at, title: x.title, body: x.body, icon: "document-text-outline", read: x.read, out: `${hw!.origin}${x.link}`, from: "繳作業系統" }));
    return [...own, ...other].sort((a, b) => (a.at < b.at ? 1 : -1));
  }, [items, hw, more]);
  const days = useMemo(() => {
    const list: { day: string; rows: Row[] }[] = [];
    for (const r of rows) {
      const day = dayText(r.at);
      if (list.at(-1)?.day !== day) list.push({ day, rows: [] });
      list.at(-1)!.rows.push(r);
    }
    return list;
  }, [rows]);
  return (
    <Screen title="通知" up="/chat" gap={14} onRefresh={reload} right={<TopBarButton icon="settings-outline" label="通知設定" tone="text" href="/me/settings/notices" />}>
      {todos?.n ? (
        <View style={{ gap: sp(8) }}>
          <Text variant="headline">要你處理的事（{todos.n}）</Text>
          <TodoCards data={todos} />
        </View>
      ) : null}
      {hw && !hw.ok ? <ErrorLine message="繳作業系統的通知現在讀不到，過一會兒會自己出現" /> : null}
      {!first && fail ? (
        <ErrorView fail={fail} onRetry={() => void reload()} />
      ) : loading ? (
        <SkeletonRows count={7} />
      ) : (
        <List
          items={days}
          keyOf={(d) => d.day}
          rowHeight={220}
          gap={sp(14)}
          more={more}
          empty={todos?.n ? null : <EmptyState icon="notifications-outline" title="目前沒有新的通知" body="有報名結果、開課提醒、要你處理的事，會在這裡告訴你。" />}
          footer={loadingMore ? <LoadingRow /> : null}
          render={(d) => (
            <View style={{ gap: sp(6) }}>
              <Text variant="callout" bold tone="muted">
                {d.day}
              </Text>
              <View style={{ borderRadius: 16, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, overflow: "hidden" }}>
                {d.rows.map((r, i) => (
                  <NoticeRow key={r.key} r={r} last={i === d.rows.length - 1} />
                ))}
              </View>
            </View>
          )}
        />
      )}
    </Screen>
  );
}
function NoticeRow({ r, last }: { r: Row; last: boolean }) {
  const { c, sp, sz } = useTheme();
  return (
    <Press
      label={`${r.read ? "" : "還沒看過，"}${r.title}，${r.body}`}
      href={r.href}
      onPress={r.out ? () => openOutside(r.out!) : undefined}
      disabled={!r.href && !r.out}
      squeeze="row"
      style={{ flexDirection: "row", gap: sp(12), paddingHorizontal: sp(14), paddingVertical: sp(12), minHeight: sz(68), borderBottomWidth: last ? 0 : 1, borderBottomColor: c.border }}
    >
      <View style={{ width: sz(42), height: sz(42), borderRadius: 999, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}>
        <Icon name={r.icon as IconName} size={22} color={c.accentText} />
        {r.read ? null : <View style={{ position: "absolute", right: -1, top: -1, width: 12, height: 12, borderRadius: 6, backgroundColor: c.dangerFill, borderWidth: 2, borderColor: c.surface }} />}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Text bold lines={2} style={{ flex: 1 }}>
            {r.title}
          </Text>
          <Text variant="caption" tone="muted">
            {clockText(r.at)}
          </Text>
        </View>
        {r.body ? (
          <Text variant="callout" tone="muted" lines={2}>
            {r.body}
          </Text>
        ) : null}
        {r.from ? (
          <Text variant="caption" tone="accent">
            {r.from}
          </Text>
        ) : null}
      </View>
    </Press>
  );
}
const NOTE: Record<Kind, string> = { comment: "這裡集中顯示留言，不能回覆；要回覆請按「前往查看」", task: "這是系統通知，不能回覆" };
const NONE: Record<Kind, string> = { comment: "目前沒有新的留言。有人留言、回覆或按讚，會在這裡告訴你。", task: "目前沒有新的通知。有報名結果、開課提醒、要你處理的事，會在這裡告訴你。" };
function Talk({ kind }: { kind: Kind }) {
  const { items, first, more, fail, reload } = useMore<NoticeItem, NoticePage>(`/notices?group=${kind === "task" ? "others" : "comment"}`, { fresh: 5 });
  const todos = useTodos();
  const seen = useMemo(() => () => tellHelper(kind), [kind]);
  useSeen(items, seen);
  const rows = useMemo<Said[] | null>(
    () =>
      first
        ? [...items].reverse().map((x) => ({
            key: x.id,
            at: x.at,
            href: x.link || undefined,
            label: `${x.title}，${x.body}`,
            node: <Say x={x} />,
          }))
        : null,
    [items, first],
  );
  const tail = kind === "task" && todos?.n ? <TodoCards talk data={todos} /> : null;
  return <HelperFrame kind={kind} rows={rows} fail={fail} onRetry={() => void reload()} onTop={more ?? undefined} tail={tail} empty={NONE[kind]} note={NOTE[kind]} right={<TopBarButton icon="settings-outline" label="通知設定" tone="text" href="/me/settings/notices" />} />;
}
function Say({ x }: { x: NoticeItem }) {
  return (
    <>
      <Text bold>{x.title}</Text>
      {x.body ? <Text>{x.body}</Text> : null}
      {x.link ? (
        <Text variant="callout" bold tone="accent">
          前往查看 ›
        </Text>
      ) : null}
    </>
  );
}
