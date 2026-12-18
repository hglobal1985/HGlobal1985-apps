import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { api, type ChatFriends, type ChatPerson } from "@/api/client";
import { ChatAvatar } from "@/features/chat/chat-ui";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Button, EmptyState, ErrorView, Field, Icon, LoadingView, Screen } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { HeaderSlotScreen } from "@/ui/header-slot";

type GroupKey = "friends" | "center" | "up" | "down";
const GROUPS: { key: GroupKey; label: string; empty: string }[] = [
  { key: "friends", label: "好友", empty: "還沒有自己加的好友。按上面的「加好友」，掃對方的行動條碼。" },
  { key: "center", label: "同中心", empty: "同中心的會員開過行動大學的聊天後，會出現在這裡。" },
  { key: "up", label: "上線", empty: "你的上線開過行動大學的聊天後，會出現在這裡。" },
  { key: "down", label: "下線", empty: "白金以上會顯示自己的團隊名單。" },
];

/**
 * 好友名單（杜杜龍 2026-12-18）：預設就有「同中心、上線、下線」的會員，自己加的好友也混在同一頁（各一區，可收合）。
 * 點一位就打開和他的聊天室。
 */
export default function ChatFriendsScreen() {
  const { c } = useTheme();
  const { member } = useSession();
  const { data, error, reload } = useApi<ChatFriends>(member ? "/chat/friends" : null);
  const [q, setQ] = useState("");
  const [shut, setShut] = useState<Partial<Record<GroupKey, boolean>>>({});
  const [busy, setBusy] = useState(false);
  const key = q.trim().toLowerCase();
  const lists = useMemo(() => GROUPS.map((g) => ({ ...g, people: (data?.[g.key] ?? []).filter((p) => !key || p.name.toLowerCase().includes(key) || p.center.toLowerCase().includes(key)) })), [data, key]);
  const head = <HeaderSlotScreen title="好友" backTo="/notices" />;
  if (!member) return <Screen noPull header={false}>{head}<EmptyState icon="people-outline" title="登入後才能看好友" /></Screen>;
  if (!data) return <Screen noPull header={false}>{head}{error ? <ErrorView message={error} onRetry={reload} /> : <LoadingView />}</Screen>;
  const open = async (p: ChatPerson) => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await api<{ convId: number }>("POST", "/chat/open", { sub: p.sub });
      router.push(`/chat/${r.convId}` as never);
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen noPull header={false} gap={space.md}>
      {head}
      <Button label="加好友（我的行動條碼／掃描）" icon="person-add-outline" onPress={() => router.push("/chat/add" as never)} fullWidth />
      <Field label="搜尋" value={q} onChange={setQ} placeholder="名字或中心" />
      {lists.map((g) => (
        <View key={g.key}>
          <Pressable accessibilityRole="button" accessibilityLabel={`${g.label} ${g.people.length} 位，${shut[g.key] ? "展開" : "收起"}`} onPress={() => setShut({ ...shut, [g.key]: !shut[g.key] })} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: c.border }}>
            <Text style={{ fontSize: 14, fontWeight: "700", color: c.textMuted }}>{g.label} {g.people.length}</Text>
            <Icon name={shut[g.key] ? "chevron-down" : "chevron-up"} size={18} color={c.textMuted} />
          </Pressable>
          {shut[g.key] ? null : g.people.length === 0 ? (
            <AppText tone="muted" style={{ paddingVertical: space.md }}>{key ? "沒有符合的人" : g.empty}</AppText>
          ) : (
            g.people.map((p) => (
              <Pressable key={p.sub} accessibilityRole="button" accessibilityLabel={`和${p.name}聊天`} onPress={() => void open(p)} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: 8, opacity: pressed ? 0.6 : 1 })}>
                <ChatAvatar url={p.avatarUrl} name={p.name} size={46} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: "600", color: c.text }}>{p.name}</Text>
                  {p.center || p.rankLabel ? <Text numberOfLines={1} style={{ fontSize: 12, color: c.textMuted }}>{[p.center, p.rankLabel].filter(Boolean).join(" · ")}</Text> : null}
                </View>
              </Pressable>
            ))
          )}
        </View>
      ))}
    </Screen>
  );
}
