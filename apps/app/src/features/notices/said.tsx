/** 三位 AI助理共用的：把通知變成對話裡的一則、看過了就標記、右上角的「通知設定」。鈴鐺那一頁已經永久移除（杜杜龍 2026-12-27）。 */
import { useEffect, useMemo, useRef } from "react";
import { View } from "react-native";
import { api, useMore } from "@kit/data";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { EmptyState, LoginPrompt, Screen, Text, TopBarButton } from "@kit/ui";
import { HELPER_NAME, type ChatHelper } from "@shared/chat.ts";
import type { NoticeItem, NoticePage } from "@shared/talk.ts";
import { setCounts } from "@/features/chat/counts.ts";
import type { Said } from "@/features/chat/helper-frame.tsx";
import { tellHelper } from "@/features/chat/home-store.ts";

type Kind = ChatHelper["key"];
/** 這一位的通知。fresh：剛看過的不用馬上重抓。 */
export function useNotices(kind: Kind) {
  const got = useMore<NoticeItem, NoticePage>(`/notices?helper=${kind}`, { fresh: 5 });
  const newest = got.items[0]?.at;
  const unread = got.first?.unread ?? 0;
  const sent = useRef("");
  // 打開了就算看過，和聊天室一樣：外面的數字馬上變，畫面上的紅點留著，才知道哪些是新的。
  useEffect(() => {
    if (!newest || !unread || sent.current === newest) return;
    const t = setTimeout(() => {
      sent.current = newest;
      api<{ unread: number }>("POST", "/notices/read", { helper: kind, until: newest }).then(
        (r) => {
          setCounts({ n: r.unread });
          tellHelper(kind);
        },
        () => (sent.current = ""),
      );
    }, 900);
    return () => clearTimeout(t);
  }, [kind, newest, unread]);
  const rows = useMemo(() => got.items.map(saidOf), [got.items]);
  return { ...got, rows };
}
const saidOf = (x: NoticeItem): Said => said({ key: x.id, at: x.at, title: x.title, body: x.body, read: x.read, href: x.link || undefined });
/** 一則通知在對話裡的樣子。from＝別的 App 來的，寫清楚是哪一個。 */
export function said({ key, at, title, body, read, from, ...go }: Pick<Said, "key" | "at" | "href" | "onPress"> & { title: string; body: string; read: boolean; from?: string }): Said {
  return { key, at, ...go, label: `${read ? "" : "還沒看過，"}${title}，${body}`, node: <Say title={title} body={body} read={read} from={from} more={!!go.href || !!go.onPress} /> };
}
function Say({ title, body, read, from, more }: { title: string; body: string; read: boolean; from?: string; more: boolean }) {
  const { c, sz } = useTheme();
  return (
    <>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Text bold style={{ flexShrink: 1 }}>
          {title}
        </Text>
        {read ? null : <View style={{ width: sz(10), height: sz(10), borderRadius: 99, marginTop: sz(7), flexShrink: 0, backgroundColor: c.dangerFill }} />}
      </View>
      {body ? <Text>{body}</Text> : null}
      {from ? (
        <Text variant="caption" tone="muted">
          {from}
        </Text>
      ) : null}
      {more ? (
        <Text variant="callout" bold tone="accent">
          前往查看 ›
        </Text>
      ) : null}
    </>
  );
}
export const NoticeSettings = () => <TopBarButton icon="settings-outline" label="通知設定" tone="text" href="/me/settings/notices" />;

/** 通知只有本人看得到：沒登入的先登入；用別人的身分看時不顯示。可以看就回 null。 */
export function useSealed(kind: Kind) {
  const { state, viewAs } = useSession();
  if (state !== "guest" && !viewAs) return null;
  return (
    <Screen title={HELPER_NAME[kind]} up="/chat">
      {viewAs ? <EmptyState icon="lock-closed-outline" title="通知只有本人看得到" body="用別人的身分看畫面時，不會顯示他的通知。" /> : <LoginPrompt title="登入後就能收到通知" />}
    </Screen>
  );
}
