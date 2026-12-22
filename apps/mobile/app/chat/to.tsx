import { router, useLocalSearchParams } from "expo-router";
import { useEffect } from "react";
import { api } from "@/api/client";
import { LoadingView, Screen } from "@/ui";

/**
 * 群發推播點進來的轉接頁（杜杜龍 2026-12-22 群發新架構）：`/chat/to?sub=對方`。
 * 群發只記一筆，推播發出去的時候會員和送的人的對話可能還沒建立，所以推播的連結不能直接寫聊天室編號：
 * 先請伺服器打開（沒有就建立、把還沒拿到的群發放進去），再換到那個聊天室。打不開就回聊天首頁。
 */
export default function ChatTo() {
  const { sub } = useLocalSearchParams<{ sub?: string }>();
  useEffect(() => {
    let alive = true;
    api<{ convId: number }>("POST", "/chat/open", { sub: sub ?? "" })
      .then((r) => alive && router.replace(`/chat/${r.convId}` as never))
      .catch(() => alive && router.replace("/notices" as never));
    return () => {
      alive = false;
    };
  }, [sub]);
  return (
    <Screen noPull>
      <LoadingView />
    </Screen>
  );
}
