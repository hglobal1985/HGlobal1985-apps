import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { api, type ChatPerson, type ChatSearchHit, type ChatTab } from "@/api/client";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { LoadingLadybug } from "@/ui";
import { Hl, hasWord, useSettled } from "./chat-find";
import { ChatAvatar } from "./chat-ui";
import { RoleAvatar } from "./role-avatars";

/** 搜尋結果的日期：今年＝月/日，其他年＝年/月/日（台灣時間）。 */
function shortDay(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 8 * 3600_000);
  const now = new Date(Date.now() + 8 * 3600_000);
  const md = `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
  return d.getUTCFullYear() === now.getUTCFullYear() ? md : `${d.getUTCFullYear()}/${md}`;
}

type Kind = "people" | "msgs";

/**
 * 聊天首頁的搜尋結果（杜杜龍 2026-12-18，照 LINE）：上面一排分頁（聯絡人／訊息，底下黑線＝目前這一頁），
 * 再來「訊息 2」這樣的小標題，每一列＝頭像、名字、右邊日期、底下訊息內容（關鍵字綠色字，最多兩行）。
 * 只搜尋目前這個分類：「全部」＝我所有的對話；好友／中心／上線／下線＝這個分類裡的人。點訊息＝進聊天室、直接跳到那一則。
 */
export function HomeFindResults({ q, tab, people, roles, onRole, onPerson }: { q: string; tab: ChatTab; people: ChatPerson[]; roles: { tab: "comment" | "system" | "line"; name: string }[]; onRole: (t: "comment" | "system" | "line") => void; onPerson: (p: ChatPerson) => void }) {
  const { c } = useTheme();
  const k = useSettled(q).trim();
  const [hits, setHits] = useState<ChatSearchHit[] | null>(null);
  const [kind, setKind] = useState<Kind>("msgs");
  useEffect(() => {
    if (!k) return setHits(null);
    let alive = true;
    setHits(null);
    api<{ hits: ChatSearchHit[] }>("GET", `/chat/search?q=${encodeURIComponent(k)}`)
      .then((r) => alive && setHits(r.hits))
      .catch(() => alive && setHits([]));
    return () => {
      alive = false;
    };
  }, [k]);
  if (!k) return null;
  const inTab = new Set(people.map((p) => p.sub));
  const msgs = (hits ?? []).filter((h) => tab === "all" || inTab.has(h.peer.sub));
  const seen = new Set<string>();
  const ppl = people.filter((p) => !seen.has(p.sub) && (seen.add(p.sub), hasWord(p.name, k)));
  const rl = roles.filter((r) => hasWord(r.name, k));
  const nPeople = ppl.length + rl.length;
  // 沒有聯絡人符合就只留「訊息」一頁；有聯絡人、沒有訊息就自動看聯絡人。
  const cur: Kind = nPeople && (kind === "people" || (hits && !msgs.length)) ? "people" : "msgs";
  const tabBtn = (v: Kind, label: string) => (
    <Pressable key={v} accessibilityRole="tab" accessibilityState={{ selected: cur === v }} onPress={() => setKind(v)} style={{ paddingTop: 14, marginRight: space.xl }}>
      <Text style={{ fontSize: 17, fontWeight: "700", color: cur === v ? c.text : c.textMuted, paddingBottom: 12 }}>{label}</Text>
      <View style={{ height: 3, backgroundColor: cur === v ? c.text : "transparent" }} />
    </Pressable>
  );
  const row = (key: string, avatar: React.ReactNode, name: string, right: string, sub: React.ReactNode, onPress: () => void) => (
    <Pressable key={key} accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ flexDirection: "row", gap: space.md, paddingHorizontal: space.lg, paddingVertical: 10, backgroundColor: pressed ? c.border : "transparent" })}>
      {avatar}
      <View style={{ flex: 1, minWidth: 0, gap: 3, justifyContent: "center" }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
          <Text numberOfLines={1} style={{ flex: 1, fontSize: 17, color: c.text }}>{name}</Text>
          {right ? <Text style={{ fontSize: 13, color: c.textMuted }}>{right}</Text> : null}
        </View>
        {sub}
      </View>
    </Pressable>
  );
  return (
    <View>
      <View style={{ flexDirection: "row", paddingHorizontal: space.lg, borderBottomWidth: 1, borderBottomColor: c.border }}>
        {nPeople ? tabBtn("people", "聯絡人") : null}
        {tabBtn("msgs", "訊息")}
      </View>
      {cur === "msgs" && !hits ? <View style={{ padding: space.xl, alignItems: "center" }}><LoadingLadybug /></View> : null}
      {cur === "msgs" && hits ? (
        <>
          <Text style={{ fontSize: 17, fontWeight: "700", color: c.text, paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.sm }}>訊息 {msgs.length}</Text>
          {msgs.map((h) =>
            row(
              `${h.convId}-${h.seq}`,
              <ChatAvatar sub={h.peer.sub} url={h.peer.avatarUrl} name={h.peer.name} size={54} badge={h.peer.badge} />,
              h.peer.name,
              shortDay(h.at),
              <Text numberOfLines={2} style={{ fontSize: 15, lineHeight: 21, color: c.textMuted }}><Hl text={h.body.replace(/\s+/g, " ")} q={k} mode="list" /></Text>,
              () => router.push(`/chat/${h.convId}?find=${encodeURIComponent(k)}&seq=${h.seq}` as never),
            ),
          )}
          {!msgs.length ? <Text style={{ fontSize: 15, color: c.textMuted, paddingHorizontal: space.lg, paddingTop: space.sm }}>沒有符合「{k}」的訊息</Text> : null}
        </>
      ) : null}
      {cur === "people" ? (
        <>
          <Text style={{ fontSize: 17, fontWeight: "700", color: c.text, paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.sm }}>聯絡人 {nPeople}</Text>
          {rl.map((r) => row(r.tab, <RoleAvatar kind={r.tab} size={54} />, r.name, "", null, () => onRole(r.tab)))}
          {ppl.map((p) => row(p.sub, <ChatAvatar sub={p.sub} url={p.avatarUrl} name={p.name} size={54} badge={p.badge} />, p.name, "", <Text numberOfLines={1} style={{ fontSize: 13, color: c.textMuted }}>{[p.rankLabel, p.center].filter(Boolean).join("・")}</Text>, () => onPerson(p)))}
        </>
      ) : null}
    </View>
  );
}
