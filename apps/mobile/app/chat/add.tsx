import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Platform, View } from "react-native";
import { api, CHAT_MEMBER_CODE_RE, chatAddUrl, chatCodeOf, type ChatFriends, type ChatPerson } from "@/api/client";
import { ChatAvatar } from "@/features/chat/chat-ui";
import { QrScanner } from "@/features/chat/qr-scanner";
import { QrCode } from "@/features/invite-button";
import { useMemberNumberGate } from "@/features/my-lists/member-number-gate";
import { useApi, useSession } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, Card, EmptyState, ErrorView, LoadingView, NoticeBox, Screen, SegmentTabs } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { HeaderSlotScreen } from "@/ui/header-slot";

type Mode = "mine" | "scan";
const ORIGIN = Platform.OS === "web" && typeof location !== "undefined" ? location.origin : "https://learn.hglobal1985.com";

/**
 * 加好友（杜杜龍 2026-12-18；聊天頁右上角的＋）：「我的行動條碼」給對方掃、「掃描行動條碼」掃對方的，兩個可以切換。
 * 條碼內容是行動大學的網址，所以用手機內建相機掃也會打開這一頁、自動加好友。
 * 網址＝`/chat/TW9475831`（chat/ 後面直接接會員編號代碼，杜杜龍 2026-12-18；由 app/chat/[id].tsx 認出是會員編號後顯示這一頁；舊的 `/chat/add?TW9475831` 也有效）；還沒有可用編號的會員，打開「我的行動條碼」先請他填
 * （共用 useMemberNumberGate：安麗事業經營者一定要填、消費者可勾「不知道編號」改用系統自動編號、非安麗會員本來就有系統編號）。
 * 舊的 `/chat/add?c=短碼` 網址仍然有效。
 */
const GATE_TEXT = { title: "先填會員編號", body: "你的加好友網址會用你的會員編號（例如 learn.hglobal1985.com/chat/TW9475831），也會同步存到會員中心。" };
/** 網址 `/chat/add?TW9475831` 的代碼（沒有等號的參數）。 */
const memberCodeInUrl = (params: Record<string, string | string[] | undefined>): string => {
  const k = Object.keys(params).find((x) => CHAT_MEMBER_CODE_RE.test(x));
  if (k) return k;
  if (Platform.OS === "web" && typeof location !== "undefined") return chatCodeOf(location.href);
  return "";
};
export default function ChatAddScreen() {
  return <ChatAdd />;
}
/** code：從 `/chat/TW9475831` 進來時的會員編號代碼。 */
export function ChatAdd({ code }: { code?: string }) {
  const params = useLocalSearchParams<Record<string, string>>();
  const fromLink = code || params.c || memberCodeInUrl(params);
  const { member } = useSession();
  const [mode, setMode] = useState<Mode>("mine");
  const { data, error, reload } = useApi<ChatFriends>(member ? "/chat/friends" : null);
  const [err, setErr] = useState<string | null>(null);
  const busy = useRef(false);
  const gate = useMemberNumberGate(reload, GATE_TEXT);
  const asked = useRef(false);
  // 還沒有可用的會員編號：打開「我的行動條碼」時先請他填一次（取消就先用舊的短碼條碼）。
  useEffect(() => {
    if (mode === "mine" && data && !data.me.publicCode && !asked.current) {
      asked.current = true;
      void gate.check();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, data]);
  const add = async (scanned: string) => {
    const code = chatCodeOf(scanned);
    if (!code) return setErr("這不是行動大學的加好友行動條碼。");
    if (busy.current) return;
    busy.current = true;
    setErr(null);
    try {
      const r = await api<{ person: ChatPerson; convId: number }>("POST", "/chat/friends", { code });
      flashText(`已經和${r.person.name}成為好友`);
      router.replace(`/chat/${r.convId}` as never);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      busy.current = false;
    }
  };
  // 從別人的條碼網址進來：登入後自動加好友。
  useEffect(() => {
    if (member && fromLink) void add(String(fromLink));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!member, fromLink]);
  const head = <HeaderSlotScreen title="加好友" backTo="/notices" />;
  if (!member) return <Screen noPull header={false}>{head}<EmptyState icon="person-add-outline" title="登入後才能加好友" /></Screen>;
  if (!data) return <Screen noPull header={false}>{head}{error ? <ErrorView message={error} onRetry={reload} /> : <LoadingView />}</Screen>;
  return (
    <Screen noPull header={false}>
      {head}
      <SegmentTabs options={[{ key: "mine", label: "我的行動條碼" }, { key: "scan", label: "掃描行動條碼" }]} value={mode} onChange={setMode} />
      {err ? <NoticeBox tone="danger" text={err} /> : null}
      {mode === "mine" ? (
        <Card>
          <View style={{ alignItems: "center", gap: space.md, paddingVertical: space.md }}>
            <ChatAvatar url={data.me.avatarUrl} name={data.me.name} size={64} />
            <AppText style={{ fontSize: 18, fontWeight: "700" }}>{data.me.name}</AppText>
            <QrCode value={chatAddUrl(ORIGIN, data.me.publicCode || data.me.code)} size={240} />
            <AppText tone="muted" style={{ textAlign: "center" }}>請對方打開行動大學「聊天 › 右上角加好友 › 掃描行動條碼」來掃，或直接用手機相機掃。掃到就互相成為好友。</AppText>
          </View>
        </Card>
      ) : (
        <QrScanner onCode={(t) => void add(t)} />
      )}
      {gate.sheet}
    </Screen>
  );
}
