/** 聊天室。網址 /chat/12＝對話編號；/chat/某人的編號＝和他聊（沒聊過就開一個新的）；/chat/TW…＝掃條碼加好友。 */
import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { api, type RequestError, useApi, withQuery } from "@kit/data";
import { useSession } from "@kit/session";
import { ErrorView, lazyPage, Loading, LoginPrompt, Screen, EmptyState } from "@kit/ui";
import { friendCodeOf } from "@shared/chat.ts";
import { useAway } from "@/shell/again.ts";
import { convOf } from "./core.ts";
import { Room } from "./room.tsx";

const AddPage = lazyPage(() => import("./add-page"));

export default function RoomPage() {
  const q = useLocalSearchParams<{ id: string; as?: string; find?: string; at?: string; go?: string }>();
  const { state, viewAs } = useSession();
  useAway("chat", true);
  if (state === "unknown") return <Frame wait />;
  if (friendCodeOf(q.id)) return q.go && state === "member" && !viewAs ? <Straight key={q.id} code={q.id} /> : <AddPage code={q.id} />;
  if (viewAs)
    return (
      <Frame>
        <EmptyState icon="lock-closed-outline" title="聊天內容只有本人看得到" body="用別人的身分看畫面時，不會顯示他的聊天。" />
      </Frame>
    );
  if (state === "guest")
    return (
      <Frame>
        <LoginPrompt title="登入後就能聊天" />
      </Frame>
    );
  const sec = q.as === "sec";
  const conv = convOf(q.id);
  return conv ? <Room key={`${q.id}${sec}`} conv={conv} sec={sec} find={q.find} at={q.at} /> : <Opening key={q.id} to={q.id} sec={sec} />;
}
function Frame({ wait, children }: { wait?: boolean; children?: React.ReactNode }) {
  return (
    <Screen title="聊天" up="/chat">
      {wait ? <Loading /> : children}
    </Screen>
  );
}
/** 用會員編號直接開聊天（名片、人物頁、舊通知）：已經可以聊就進聊天室，還不行就停在加好友。 */
function Straight({ code }: { code: string }) {
  const { data, fail } = useApi<{ peer: { id: string }; can: boolean; me: boolean }>(withQuery("/chat/friends", { code }));
  const to = data?.can && !data.me ? data.peer.id : null;
  if (to) return <Opening to={to} sec={false} />;
  return data || fail ? <AddPage code={code} /> : <Frame wait />;
}
/** 和這個人聊：先問到是哪一間，網址不換（重新整理、分享都還是這個人）。 */
function Opening({ to, sec }: { to: string; sec: boolean }) {
  const [conv, setConv] = useState<number | null>(null);
  const [fail, setFail] = useState<RequestError | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    api<{ id: number }>("POST", "/chat/open", { to, ...(sec ? { as: "sec" } : {}) }).then(
      (r) => live && setConv(r.id),
      (e: RequestError) => live && setFail(e),
    );
    return () => void (live = false);
  }, [to, sec, n]);
  if (conv) return <Room conv={conv} sec={sec} />;
  return <Frame wait={!fail}>{fail ? <View><ErrorView fail={fail} onRetry={() => (setFail(null), setN((x) => x + 1))} /></View> : null}</Frame>;
}
