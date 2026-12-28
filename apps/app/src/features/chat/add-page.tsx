/** 加好友：給對方掃自己的條碼、掃對方的、打會員編號。從條碼的網址（/chat/TW…）進來時先給他看是誰。 */
import { useGlobalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, useApi, withQuery } from "@kit/data";
import { go, useStay } from "@kit/layers";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Button, Card, EmptyState, ErrorView, Field, flashText, fullUrl, lazyPart, Loading, LoginPrompt, QrCode, QrPhoto, Screen, SegmentTabs, shareLink, Text, useSheetDismiss, BottomSheet, undoBar, type UndoInfo } from "@kit/ui";
import { friendCodeOf, friendUrl, type ChatPeer } from "@shared/chat.ts";
import { useAway } from "@/shell/again.ts";
import { useMyCode } from "../pass/am-card.tsx";
import { peerTitle } from "./core.ts";
import { Face } from "./face.tsx";
import { homeChanged } from "./home-store.ts";

const Scan = lazyPart(() => import("./scan"));
type State = { peer: ChatPeer; friend: boolean; can: boolean; me: boolean };
type Code = { code: string | null; short: string; name: string };

export default function AddPage({ code }: { code?: string }) {
  const q = useGlobalSearchParams<Record<string, string>>();
  const { state, viewer, viewAs } = useSession();
  useAway("chat", true);
  // 舊的網址把編號寫在問號後面、沒有等號（/chat/add?TW1234567），或是短碼（?c=…）。
  const fromLink = code ?? q.c ?? Object.keys(q).find((k) => /^[A-Z]{2}\d{4,}/i.test(k)) ?? "";
  const [mode, setMode] = useStay<"mine" | "scan">("mode", "mine");
  const [got, setGot] = useState(fromLink);
  const [typed, setTyped] = useState("");
  const look = (text: string) => {
    if (friendCodeOf(text)) setGot(text);
    else flashText("這不是行動大學的加好友條碼或會員編號", "bad");
  };
  const page = (body: React.ReactNode) => (
    <Screen title="加好友" up="/chat" gap={14}>
      {body}
    </Screen>
  );
  if (state === "unknown") return page(<Loading />);
  if (state === "guest") return page(<LoginPrompt title="登入後就能加好友" />);
  if (viewAs || !viewer) return page(<EmptyState icon="lock-closed-outline" title="用別人的身分看時，不能加好友" />);
  return page(
    <>
      <SegmentTabs
        options={[
          { key: "mine", label: "我的行動條碼", icon: "qr-code-outline" },
          { key: "scan", label: "掃描行動條碼", icon: "scan-outline" },
        ]}
        value={mode}
        onChange={setMode}
      />
      {mode === "mine" ? <Mine /> : <Scan onCode={setGot} />}
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Field label="輸入會員編號" placeholder="例如 TW1234567" value={typed} onChange={setTyped} onEnter={() => typed.trim() && look(typed)} />
        </View>
        <Button label="找" disabled={!typed.trim()} onPress={() => look(typed)} />
      </View>
      {got ? <Found key={got} text={got} meet={q.s === "1" && got === fromLink} onClose={() => setGot("")} /> : null}
    </>,
  );
}
function Mine() {
  const { sp } = useTheme();
  const { viewer } = useSession();
  const { data, fail, reload } = useApi<Code>("/chat/code", { fresh: 600 });
  const mine = useMyCode();
  if (!data || !mine) return fail ? <ErrorView compact fail={fail} onRetry={() => void reload()} /> : <Loading />;
  const url = friendUrl(fullUrl("").replace(/\/$/, ""), data);
  return (
    <Card>
      <View style={{ alignItems: "center", gap: sp(10) }}>
        <Face peer={{ id: viewer!.id, name: viewer!.name, avatar: viewer!.avatar, badge: viewer!.badge }} size={64} />
        <Text variant="title" center>
          {data.name}
        </Text>
        {mine.photo ? <QrPhoto src={mine.photo} size={220} /> : <QrCode text={url} size={220} />}
        {data.code ? (
          <Text tone="muted">會員編號 {data.code}</Text>
        ) : (
          <>
            <Text tone="muted" center>
              填好會員編號，加好友的網址就會用你的編號
            </Text>
            <Button size="small" variant="secondary" label="填會員編號" href="/me/settings/profile" />
          </>
        )}
        <Button variant="secondary" icon="share-outline" label="分享我的條碼" onPress={() => void shareLink({ title: `加${data.name}為好友`, url })} />
      </View>
    </Card>
  );
}
/** 掃到、打對以後：先看是誰，按「加好友」才加。meet＝掃的是「掃碼加好友」那一張：同時互相訂閱。 */
function Found({ text, meet, onClose }: { text: string; meet: boolean; onClose: () => void }) {
  return (
    <BottomSheet title="加好友" onClose={onClose} closeLabel={false}>
      <Who text={text} meet={meet} />
    </BottomSheet>
  );
}
function Who({ text, meet }: { text: string; meet: boolean }) {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const { data, fail, reload } = useApi<State>(withQuery("/chat/friends", { code: text }));
  const [busy, setBusy] = useState(false);
  if (!data) return fail ? <ErrorView compact fail={fail} onRetry={() => void reload()} /> : <Loading />;
  const { peer } = data;
  const add = async () => {
    setBusy(true);
    try {
      if (meet) {
        const { undo } = await api<{ undo: UndoInfo | null }>("POST", "/chat/meet", { code: text });
        homeChanged();
        if (undo) undoBar(undo, homeChanged);
      } else if (!data.friend) {
        await api("POST", "/chat/friends", { id: peer.id });
        homeChanged();
        flashText(`已經和${peer.name}成為好友`, "good");
      }
      close(() => go(`/chat/${peer.id}`, "replace"));
    } catch (e) {
      setBusy(false);
      flashText(errorText(e), "bad");
    }
  };
  return (
    <View style={{ alignItems: "center", gap: sp(10), paddingVertical: sp(6) }}>
      <Face peer={peer} size={76} />
      <Text variant="title" center>
        {peerTitle(peer)}
      </Text>
      {peer.rankName ? <Text tone="muted">{peer.rankName}</Text> : null}
      {data.me ? <Text tone="muted">這是你自己的條碼</Text> : <Button fullWidth loading={busy} icon={data.friend ? "chatbubble-outline" : "person-add-outline"} label={data.friend ? "已經是好友，去聊天" : meet ? "互加好友、互相訂閱" : "加好友"} onPress={() => void add()} />}
    </View>
  );
}
