import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { api, CHAT_SECRETARY_NAME, type ChatBroadcastInfo, type ChatBroadcastRow, type Rank } from "@/api/client";
import { useApi } from "@/state/session";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useTheme } from "@/theme/theme";
import { radius, space, type } from "@/theme/tokens";
import { Button, ErrorView, LoadingView, Screen, SegmentTabs } from "@/ui";
import { flashText } from "@/ui/flash-notice";

/**
 * 秘書群發（杜杜龍 2026-12-18）：目前擔任秘書的會員，一鍵把同一則訊息用「寰宇總部秘書」的身分發給全體會員，
 * 或依獎銜（例如全體鑽石）、中心（例如新竹中心）篩選的會員。訊息進到每個人和秘書的對話裡（永久保留、不能刪），
 * 後端分批在背景送完（core/chat-broadcast.ts），這一頁可以看進度。每位收件人一律推播到手機（杜杜龍 2026-12-18）。
 * 對象＝全部已註冊會員（在行動大學登入過的會員，不論有沒有打開過聊天）；獎銜、中心以中央會員資料為準。
 */
let draft = ""; // 離開時選「儲存後離開」：先把寫到一半的訊息留著，下次進來還在

type Who = "all" | "pick";

export default function ChatBroadcastPage() {
  const { c } = useTheme();
  const [info, setInfo] = useState<ChatBroadcastInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState(draft);
  const [who, setWho] = useState<Who>("all");
  const [ranks, setRanks] = useState<string[]>([]);
  const [centers, setCenters] = useState<string[]>([]);
  const [n, setN] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const rankList = useApi<Rank[]>("/ranks");
  const centerList = useApi<string[]>("/centers");
  const load = useCallback(async () => {
    try {
      setInfo(await api<ChatBroadcastInfo>("GET", "/chat/broadcast"));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
      return undefined;
    }, [load]),
  );
  // 還有沒送完的群發：每 5 秒更新一次進度。
  const running = !!info?.list.some((b) => b.status === "running");
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => void load(), 5000);
    return () => clearInterval(t);
  }, [running, load]);
  // 篩選條件一改就重算人數（停手 0.3 秒後才問伺服器）。
  const ask = useRef(0);
  useEffect(() => {
    if (who === "all") return setN(info?.total ?? null);
    if (!ranks.length && !centers.length) return setN(0);
    const my = ++ask.current;
    setN(null);
    const t = setTimeout(() => {
      api<{ n: number }>("POST", "/chat/broadcast/count", { ranks, centers })
        .then((r) => my === ask.current && setN(r.n))
        .catch(() => undefined);
    }, 300);
    return () => clearTimeout(t);
  }, [who, ranks, centers, info?.total]);
  useUnsavedPrompt({
    dirty: text.trim() !== "" && text !== draft,
    save: () => {
      draft = text;
      return true;
    },
    discard: () => {
      draft = "";
    },
  });
  const send = async () => {
    if (busy || !text.trim() || !n) return;
    setBusy(true);
    try {
      const r = await api<{ id: number; total: number }>("POST", "/chat/broadcast", { body: text, ranks: who === "all" ? [] : ranks, centers: who === "all" ? [] : centers });
      flashText(`已開始發送給 ${r.total} 位，下面可以看進度`);
      draft = "";
      setText("");
      await load();
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const toggle = (list: string[], set: (v: string[]) => void, k: string) => set(list.includes(k) ? list.filter((x) => x !== k) : [...list, k]);
  const chip = (label: string, count: number, on: boolean, onPress: () => void) => (
    <Pressable key={label} accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled: !count }} accessibilityLabel={`${label} ${count} 位`} disabled={!count} onPress={onPress} style={{ paddingHorizontal: 14, minHeight: 40, borderRadius: 20, justifyContent: "center", borderWidth: on ? 2 : 1, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accentSoft : "transparent", opacity: count ? 1 : 0.45 }}>
      <Text style={{ ...type.body, color: c.text, fontWeight: on ? "700" : "400" }}>
        {label} <Text style={{ color: c.textMuted }}>{count}</Text>
      </Text>
    </Pressable>
  );
  if (!info) return <Screen noPull>{error ? <ErrorView message={error} onRetry={() => void load()} /> : <LoadingView />}</Screen>;
  const ready = !!text.trim() && !!n && !busy;
  return (
    <Screen noPull>
      <Text style={{ ...type.callout, color: c.textMuted }}>用「{CHAT_SECRETARY_NAME}」的身分，把同一則訊息發到每位會員和秘書的對話裡（永久保留、不能收回）。對象是全部已註冊的 {info.total} 位會員（沒打開過聊天的也收得到），每一位都會收到手機推播。</Text>
      <TextInput
        value={text}
        onChangeText={setText}
        multiline
        placeholder="要發給大家的訊息"
        placeholderTextColor={c.textMuted}
        accessibilityLabel="群發訊息內容"
        style={{ ...type.body, color: c.text, minHeight: 120, textAlignVertical: "top", borderWidth: 1, borderColor: c.border, borderRadius: radius.md, padding: space.md, backgroundColor: c.surface }}
      />
      <SegmentTabs<Who> options={[{ key: "all", label: "全體會員" }, { key: "pick", label: "依獎銜／中心" }]} value={who} onChange={setWho} />
      {who === "pick" ? (
        <View style={{ gap: space.md }}>
          <Text style={{ ...type.headline, color: c.text }}>獎銜（可複選）</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>{(rankList.data ?? []).map((r) => chip(r.name, info.ranks[r.name] ?? 0, ranks.includes(r.name), () => toggle(ranks, setRanks, r.name)))}</View>
          <Text style={{ ...type.headline, color: c.text }}>中心（可複選）</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>{(centerList.data ?? []).map((k) => chip(k, info.centers[k] ?? 0, centers.includes(k), () => toggle(centers, setCenters, k)))}</View>
          <Text style={{ ...type.callout, color: c.textMuted }}>獎銜和中心都選時＝兩個條件都符合的人（例如「鑽石」＋「新竹中心」＝新竹中心的鑽石）。灰色＝名錄裡還沒有這一類的人。</Text>
        </View>
      ) : null}
      <Button label={busy ? "發送中…" : n == null ? "計算人數中…" : `發送給 ${n} 位`} disabled={!ready} onPress={() => void send()} fullWidth />
      {info.list.length ? (
        <View style={{ gap: space.sm }}>
          <Text style={{ ...type.headline, color: c.text }}>最近的群發</Text>
          {info.list.map((b) => <BroadcastRow key={b.id} b={b} />)}
        </View>
      ) : null}
    </Screen>
  );
}

function BroadcastRow({ b }: { b: ChatBroadcastRow }) {
  const { c } = useTheme();
  const who = b.ranks.length || b.centers.length ? [...b.ranks, ...b.centers].join("、") : "全體會員";
  return (
    <View style={{ borderWidth: 1, borderColor: c.border, borderRadius: radius.md, padding: space.md, gap: 4 }}>
      <Text numberOfLines={2} style={{ ...type.body, color: c.text }}>{b.body}</Text>
      <Text style={{ ...type.callout, color: c.textMuted }}>
        {b.createdAt.slice(0, 16).replace("T", " ")}・{who}・{b.status === "done" ? `已送出 ${b.sent} 位` : `發送中 ${b.sent}／${b.total}`}・{b.byName}
      </Text>
    </View>
  );
}
