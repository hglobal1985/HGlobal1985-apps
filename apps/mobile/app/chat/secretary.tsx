import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { View } from "react-native";
import { api, CHAT_SECRETARY_BOX_NAME, CHAT_SECRETARY_NAME, type ChatConv, type ChatHome } from "@/api/client";
import { ConvRow } from "@/features/chat/chat-home";
import { FindHeader } from "@/features/chat/chat-find";
import { HomeFindResults } from "@/features/chat/chat-home-find";
import { backToChatHome } from "@/features/chat/chat-return";
import { ChatTopBar, ChatTopFrame, TopTitle } from "@/features/chat/chat-topbar";
import { verQuery, verTake, type ChatVer } from "@/features/chat/chat-ui";
import { space } from "@/theme/tokens";
import { Button, EmptyState, ErrorView, LoadingView, Screen } from "@/ui";
import { flashText } from "@/ui/flash-notice";

/**
 * 秘書信箱（杜杜龍 2026-12-18，聊天第二階段）：所有會員寫給「寰宇總部祕書」的對話，只有目前擔任秘書的會員進得來。
 * 這裡是用「秘書」這個角色的身分看、回（對話跟著角色走，換人擔任紀錄都還在）。一次讀一頁，開著每 10 秒更新第一頁。
 * 上方工具列和聊天其他畫面同一個 ChatTopBar（杜杜龍 2026-12-18「聊天不論哪一個畫面都要統一一致」）：返回＋「秘書信箱」、搜尋（全部會員與訊息）、分類膠囊（按了回聊天首頁那一類）。
 */
export default function ChatSecretaryBox() {
  const [home, setHome] = useState<ChatHome | null>(null);
  const [more, setMore] = useState<ChatConv[]>([]);
  const [next, setNext] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [finding, setFinding] = useState(false);
  const [fq, setFq] = useState("");
  const ver = useRef<ChatVer>({ v: "", at: 0 });
  const load = useCallback(async (tick = false) => {
    try {
      // 定時更新帶版本：沒變伺服器只回「沒變」（省力詢問，杜杜龍 2026-12-19）。
      const vq = tick ? verQuery(ver.current) : "";
      const r = await api<ChatHome & { v?: string; same?: boolean }>("GET", `/chat/home?as=sec${vq ? `&${vq}` : ""}`);
      if (!verTake(ver.current, r)) return;
      setHome(r);
      setNext((old) => old || r.next);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
      const t = setInterval(() => (typeof document === "undefined" || document.visibilityState === "visible") && void load(true), 10_000);
      return () => clearInterval(t);
    }, [load]),
  );
  const loadMore = async () => {
    if (!next || busy) return;
    setBusy(true);
    try {
      const r = await api<ChatHome>("GET", `/chat/home?as=sec&cursor=${encodeURIComponent(next)}`);
      setMore((old) => [...old, ...r.convs]);
      setNext(r.next);
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const first = new Set(home?.convs.map((v) => v.id));
  // 預設排序（杜杜龍 2026-12-22）：未讀的排最前面（新到舊），再來才是已讀的（新到舊）。
  const all = (home ? [...home.convs, ...more.filter((v) => !first.has(v.id))] : []).sort((a, b) => Number(b.unread > 0) - Number(a.unread > 0) || b.lastAt.localeCompare(a.lastAt));
  const convs = all;
  const top = finding ? (
    <FindHeader value={fq} onChange={setFq} onBack={() => (setFinding(false), setFq(""))} placeholder="名字或訊息" />
  ) : (
    <ChatTopBar current={null} onTab={(t) => backToChatHome(0, t)} onSearch={() => setFinding(true)} title={<TopTitle name={CHAT_SECRETARY_BOX_NAME} onBack={() => backToChatHome(0)} />} />
  );
  // 搜尋（杜杜龍 2026-12-22）：向伺服器找全部會員與所有寫給總部的訊息，不是只找畫面上已經載入的那幾位。
  if (finding && fq.trim())
    return (
      <Screen noPull header={false} topBar={<ChatTopFrame>{top}</ChatTopFrame>} gutter={0} gap={0}>
        <HomeFindResults q={fq} tab="all" sec />
      </Screen>
    );
  return (
    <Screen noPull header={false} topBar={<ChatTopFrame>{top}</ChatTopFrame>} gutter={0} gap={0}>
      {/* 秘書群發（杜杜龍 2026-12-18）：一鍵發同一則訊息給全體或篩選的會員。 */}
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.sm }}>
        <Button variant="secondary" icon="megaphone-outline" label="群發訊息給會員" onPress={() => router.push("/chat/broadcast" as never)} fullWidth />
      </View>
      {!home ? (
        error ? <ErrorView message={error} onRetry={() => void load()} /> : <LoadingView />
      ) : convs.length === 0 ? (
        <EmptyState icon="headset-outline" title="還沒有會員寫給秘書" body={`會員在聊天頁最上面點「${CHAT_SECRETARY_NAME}」傳訊息，就會出現在這裡。`} />
      ) : (
        convs.map((v) => <ConvRow key={v.id} v={v} onOpen={() => router.push(`/chat/${v.id}?as=sec` as never)} />)
      )}
      {home && next ? <View style={{ padding: space.lg }}><Button variant="secondary" label={busy ? "載入中…" : "載入更多"} disabled={busy} onPress={() => void loadMore()} fullWidth /></View> : null}
    </Screen>
  );
}
