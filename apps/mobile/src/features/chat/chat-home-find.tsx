import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { api, CHAT_REL, CHAT_SECRETARY, type ChatFoundPerson, type ChatPerson, type ChatSearch, type ChatTab } from "@/api/client";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { LoadingLadybug } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { Hl, hasWord, useSettled } from "./chat-find";
import { ChatAvatar, personTitle } from "./chat-ui";
import { RoleAvatar } from "./role-avatars";

/** 搜尋結果的日期：今年＝月/日，其他年＝年/月/日（台灣時間）。 */
function shortDay(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 8 * 3600_000);
  const now = new Date(Date.now() + 8 * 3600_000);
  const md = `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
  return d.getUTCFullYear() === now.getUTCFullYear() ? md : `${d.getUTCFullYear()}/${md}`;
}

type Kind = "all" | "people" | "msgs";
const REL_OF: Partial<Record<ChatTab, number>> = { center: CHAT_REL.center, amg: CHAT_REL.amg, up: CHAT_REL.up, down: CHAT_REL.down };

/**
 * 聊天的搜尋結果（杜杜龍 2026-12-18 照 LINE；2026-12-22 改成向伺服器找，不再只找畫面上已載入的人）：上面一排分頁
 * （全部／聯絡人／訊息，底下黑線＝目前這一頁，一打開就是「全部」＝人和訊息都列），每一列＝頭像、名字・中心簡稱、右邊日期、底下訊息內容（關鍵字綠色字，最多兩行）。
 * 「全部」分類＝我所有聊過的、有關係的人；好友／中心／上線／下線＝這個分類裡的人。我是秘書時，再列一段「用寰宇總部身分聊天」（全部會員都找得到）。
 * sec＝秘書信箱裡的搜尋：全部會員＋所有寫給總部的訊息。點訊息＝進聊天室、直接跳到那一則。
 */
export function HomeFindResults({ q, tab, people = [], roles = [], sec, onRole, onPerson }: { q: string; tab: ChatTab; people?: ChatPerson[]; roles?: { tab: "comment" | "system" | "line"; name: string }[]; sec?: boolean; onRole?: (t: "comment" | "system" | "line") => void; onPerson?: (p: ChatPerson) => void }) {
  const { c } = useTheme();
  const k = useSettled(q).trim();
  const [res, setRes] = useState<ChatSearch | null>(null);
  const [error, setError] = useState("");
  const [kind, setKind] = useState<Kind>("all");
  useEffect(() => {
    setRes(null);
    setError("");
    if (!k) return;
    let alive = true;
    api<ChatSearch>("GET", `/chat/search?q=${encodeURIComponent(k)}${sec ? "&as=sec" : ""}`)
      .then((r) => alive && setRes(r))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [k, sec]);
  if (!k) return null;
  const inTab = (p: ChatPerson) => sec || tab === "all" || people.some((x) => x.sub === p.sub) || (tab === "friend" ? p.rel !== 0 : (p.rel & (REL_OF[tab] ?? 0)) !== 0);
  const msgs = (res?.hits ?? []).filter((h) => inTab(h.peer));
  const seen = new Set<string>();
  const ppl = [...(res?.people ?? []).filter(inTab), ...people.filter((p) => hasWord(p.name, k))].filter((p) => !p.sub.startsWith("@") && !seen.has(p.sub) && seen.add(p.sub));
  const rl = roles.filter((r) => hasWord(r.name, k));
  const secPpl = tab === "all" && !sec ? (res?.secPeople ?? []) : [];
  const nPeople = ppl.length + rl.length + secPpl.length;
  /** 用寰宇總部身分打開（還沒聊過就先建立對話）。 */
  const openSec = async (p: ChatFoundPerson) => {
    try {
      const id = p.convId || (await api<{ convId: number }>("POST", "/chat/open?as=sec", { sub: p.sub })).convId;
      router.push(`/chat/${id}?as=sec` as never);
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  const tabBtn = (v: Kind, label: string) => (
    <Pressable key={v} accessibilityRole="tab" accessibilityState={{ selected: kind === v }} onPress={() => setKind(v)} style={{ paddingTop: 14, marginRight: space.xl }}>
      <Text style={{ fontSize: 17, fontWeight: "700", color: kind === v ? c.text : c.textMuted, paddingBottom: 12 }}>{label}</Text>
      <View style={{ height: 3, backgroundColor: kind === v ? c.text : "transparent" }} />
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
  const head = (t: string) => <Text style={{ fontSize: 17, fontWeight: "700", color: c.text, paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.sm }}>{t}</Text>;
  const person = (p: ChatPerson, key: string, open: () => void) => row(key, <ChatAvatar sub={p.sub} url={p.avatarUrl} name={p.name} size={54} badge={p.badge} />, personTitle(p), "", p.rankLabel ? <Text numberOfLines={1} style={{ fontSize: 13, color: c.textMuted }}>{p.rankLabel}</Text> : null, open);
  return (
    <View>
      <View style={{ flexDirection: "row", paddingHorizontal: space.lg, borderBottomWidth: 1, borderBottomColor: c.border }}>
        {tabBtn("all", "全部")}
        {tabBtn("people", `聯絡人${res ? ` ${nPeople}` : ""}`)}
        {tabBtn("msgs", `訊息${res ? ` ${msgs.length}` : ""}`)}
      </View>
      {kind !== "msgs" && nPeople ? (
        <>
          {ppl.length + rl.length ? head(`聯絡人 ${ppl.length + rl.length}`) : null}
          {rl.map((r) => row(r.tab, <RoleAvatar kind={r.tab} size={54} />, r.name, "", null, () => onRole?.(r.tab)))}
          {ppl.map((p) => person(p, p.sub, () => (sec ? void openSec(p as ChatFoundPerson) : onPerson?.(p))))}
          {secPpl.length ? head(`用寰宇總部身分聊天 ${secPpl.length}`) : null}
          {secPpl.map((p) => person(p, `sec-${p.sub}`, () => void openSec(p)))}
        </>
      ) : null}
      {!res && !error ? <View style={{ padding: space.xl, alignItems: "center" }}><LoadingLadybug /></View> : null}
      {error ? <Text style={{ fontSize: 15, color: c.danger, padding: space.lg }}>{error}</Text> : null}
      {kind !== "people" && msgs.length ? (
        <>
          {head(`訊息 ${msgs.length}`)}
          {msgs.map((h) =>
            row(
              `${h.convId}-${h.seq}`,
              <ChatAvatar sub={h.peer.sub} url={h.peer.avatarUrl} name={h.peer.name} size={54} badge={h.peer.badge} secretary={h.peer.sub === CHAT_SECRETARY} />,
              personTitle(h.peer),
              shortDay(h.at),
              <Text numberOfLines={2} style={{ fontSize: 15, lineHeight: 21, color: c.textMuted }}><Hl text={h.body.replace(/\s+/g, " ")} q={k} mode="list" /></Text>,
              () => router.push(`/chat/${h.convId}?${sec ? "as=sec&" : ""}find=${encodeURIComponent(k)}&seq=${h.seq}` as never),
            ),
          )}
        </>
      ) : null}
      {res && (kind === "all" ? !nPeople && !msgs.length : kind === "people" ? !nPeople : !msgs.length) ? <Text style={{ fontSize: 15, color: c.textMuted, padding: space.lg }}>沒有符合「{k}」的{kind === "all" ? "人或訊息" : kind === "people" ? "聯絡人" : "訊息"}</Text> : null}
    </View>
  );
}
