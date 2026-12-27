/**
 * LINE 綁定頁（/line/bind?c=代碼）：官方 LINE 回的連結點進來就到這裡。登入了就直接綁好，不用再按；
 * 還沒登入先登入，回來接著綁。這個 LINE 綁在別人身上時才問一次。
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { api, errorText, refresh, RequestError, useApi, withQuery } from "@kit/data";
import { openOutside } from "@kit/layers";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Button, Card, EmptyState, ErrorView, Icon, Loading, LoginPrompt, Screen, Text } from "@kit/ui";
import type { LineBindView, LineMine } from "@shared/line.ts";
import type { LockerMine } from "@shared/locker.ts";

const HOME = "/me/space";
export default function BindPage() {
  const { c } = useLocalSearchParams<{ c?: string }>();
  const { state } = useSession();
  const { data, fail, reload } = useApi<LineBindView>(c && state !== "unknown" ? withQuery("/line/bind", { c }) : null, { fresh: 0 });
  const [done, setDone] = useState<LineBindView | null>(null);
  const [error, setError] = useState<{ text: string; used: boolean } | null>(null);
  const [asked, setAsked] = useState(false);
  const sent = useRef(false);
  const bind = useCallback(
    async (confirm: boolean) => {
      sent.current = true;
      setError(null);
      try {
        setDone(await api<LineBindView>("POST", "/line/bind", { code: c, ...(confirm ? { confirm } : {}) }));
        void refresh("/locker/me", "/line/", "/chat/line");
      } catch (e) {
        // 剛好在這幾秒被別人綁走了：回去問要不要改綁。
        if (e instanceof RequestError && e.code === "bound_other") void reload();
        else setError({ text: errorText(e), used: e instanceof RequestError && e.code === "bind_used" });
      }
    },
    [c, reload],
  );
  const ready = state === "member" && data?.state === "ok";
  useEffect(() => {
    if (ready && !sent.current) void bind(false);
  }, [ready, bind]);
  const now = done ?? data;
  const who = now?.name ? `「${now.name}」` : "";
  const open = <Button fullWidth variant="secondary" label="打開我的雲端檔案" href={HOME} />;
  const body = () => {
    if (!c || now?.state === "used" || error?.used) return <EmptyState icon="link-outline" title="這個綁定連結已經失效" body="回到 LINE，再傳一次「綁定」兩個字給官方帳號，就會收到新的連結。" action={open} />;
    if (fail && !data) return <ErrorView fail={fail} onRetry={reload} />;
    if (!now || state === "unknown") return <Loading />;
    if (state !== "member") return state === "guest" ? <LoginPrompt icon="chatbubble-ellipses-outline" title={`綁定 LINE 帳號${who}`} body="先登入，回來就會自動綁好。綁好以後，用 LINE 傳的照片、影片、檔案會自動存進你的雲端檔案。" /> : <Loading />;
    if (now.state === "mine") return <Bound who={who} />;
    if (now.state === "locked") return <EmptyState icon="lock-closed-outline" title="這個 LINE 不能改綁" body="它已經綁定寰宇系統創辦人。" action={open} />;
    if (now.state === "other" && !asked)
      return (
        <Card gap={14}>
          <Text variant="title">{`LINE 帳號${who}現在綁在別的會員身上`}</Text>
          <Text>要改綁到你這裡嗎？改綁以後，這個 LINE 傳的東西會存進你的雲端檔案；原本那位會員已經存好的檔案不受影響。</Text>
          <Button fullWidth label="改綁到我這裡" onPress={() => (setAsked(true), void bind(true))} />
          <Button fullWidth variant="cancel" label="不要，保持原樣" href={HOME} />
        </Card>
      );
    if (error) return <EmptyState icon="alert-circle-outline" title="沒有綁成功" body={error.text} action={<Button label="再試一次" onPress={() => void bind(asked)} />} />;
    return <Loading />;
  };
  return (
    <Screen title="綁定 LINE" up={HOME}>
      {body()}
    </Screen>
  );
}
function Bound({ who }: { who: string }) {
  const { c, sp } = useTheme();
  const { data: line } = useApi<LineMine>("/line/mine", { fresh: 60 });
  const { data: mine } = useApi<LockerMine>("/locker/me", { fresh: 60 });
  return (
    <Card gap={14}>
      <View style={{ alignItems: "center", gap: sp(8), paddingVertical: sp(8) }}>
        <Icon name="checkmark-circle" size={64} color={c.success} />
        <Text variant="title" center>{`LINE 帳號${who}綁好了`}</Text>
      </View>
      <Text center>{mine?.can === "no" ? `雲端檔案開放給「${mine.minRank}」以上的會員；到了那個獎銜，用 LINE 傳的東西就會自動存進來。` : "回到 LINE，把照片、影片、檔案或網址傳給官方帳號，就會自動存進你的雲端檔案。剛才先傳的也會一起存。"}</Text>
      {line?.add ? <Button fullWidth icon="chatbubble-ellipses" label="回到官方 LINE" onPress={() => openOutside(line.add!)} /> : null}
      <Button fullWidth variant={line?.add ? "secondary" : "primary"} label="打開我的雲端檔案" href={HOME} />
    </Card>
  );
}
