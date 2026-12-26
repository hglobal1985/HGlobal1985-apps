/**
 * 打開邀請連結（/join/邀請碼、/join/邀請卡編號）：是誰邀請的，下面直接就是登入，不用再多按一次。
 * 邀請碼先記在這支手機，登入後填資料時會帶過去；連結壞了、卡過期了，一樣可以註冊。
 */
import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef } from "react";
import { View } from "react-native";
import { api, useApi } from "@kit/data";
import { go } from "@kit/layers";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Avatar, Button, Card, Screen, Skeleton, Text } from "@kit/ui";
import { usePageTitle } from "@kit/ui/page-title";
import type { InviteInfo } from "@shared/id-api.ts";
import { joinPath } from "@shared/invite.ts";
import { Door } from "@/features/gate/door.tsx";
import { keepRef } from "./ref.ts";
import { cardTitle } from "./say.ts";

export default function WelcomePage() {
  const { code = "" } = useLocalSearchParams<{ code: string }>();
  const { state, viewer } = useSession();
  const { data, fail } = useApi<InviteInfo>(`/invite/from/${encodeURIComponent(code)}`);
  usePageTitle("邀請你加入");
  useNote(code, data);
  const fresh = !!viewer?.needsSetup;
  useEffect(() => {
    if (fresh) go("/me/join", "replace");
  }, [fresh]);
  if (state === "member" || state === "unsure") return fresh ? null : <Already info={data} />;
  return <Door to="/" lead={<By info={data} fail={!!fail} />} />;
}
/** 記住是誰邀請的（第一個為準），跟伺服器說連結被打開了一次。用自己的連結不算，伺服器會看。 */
function useNote(code: string, info: InviteInfo | undefined): void {
  const done = useRef(false);
  useEffect(() => {
    if (!info || done.current) return;
    done.current = true;
    if (info.by && !info.ended) keepRef(code);
    if (info.by?.code) void api("POST", "/invite/click", { ref: info.by.code, path: joinPath(code), title: info.name ? cardTitle(info) : "註冊連結" }).catch(() => undefined);
  }, [code, info]);
}

function By({ info, fail }: { info: InviteInfo | undefined; fail: boolean }) {
  const { sp } = useTheme();
  if (!info && !fail) return <Skeleton height={64} radius={14} />;
  if (!info?.by)
    return (
      <Text bold center>
        歡迎來到寰宇行動大學
      </Text>
    );
  return (
    <View style={{ gap: sp(8) }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: sp(12) }}>
        <Avatar name={info.by.name} src={info.by.avatar} size={56} />
        <View style={{ flexShrink: 1 }}>
          <Text variant="headline" lines={2}>
            {info.by.name} 邀請你加入
          </Text>
          <Text variant="callout" tone="muted">
            {info.name && !info.ended ? `${info.name}，資料先幫你填好了` : "他的系統、中心會先幫你帶好"}
          </Text>
        </View>
      </View>
      {info.ended ? (
        <Text variant="callout" tone="warning" center>
          這張邀請卡用過或過期了，一樣可以登入，資料自己填就好
        </Text>
      ) : null}
    </View>
  );
}
/** 本來就是會員的人點到邀請連結：不用再註冊。 */
function Already({ info }: { info: InviteInfo | undefined }) {
  return (
    <Screen title="邀請你加入" up="/home" crown>
      <Card gap={14}>
        <Text variant="title" center>
          你已經是會員了
        </Text>
        <Text tone="muted" center>
          {info?.by ? `這是 ${info.by.name} 的邀請連結，你已經登入，不用再註冊。` : "你已經登入，不用再註冊。"}
        </Text>
        <Button label="去首頁" href="/home" fullWidth />
        {info?.by?.code ? <Button variant="secondary" label={`看 ${info.by.name} 的個人頁`} href={`/people/${info.by.code}`} fullWidth /> : null}
      </Card>
    </Screen>
  );
}
