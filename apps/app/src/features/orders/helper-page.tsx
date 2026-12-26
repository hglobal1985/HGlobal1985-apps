/** 邀請當這一堂的幫手（/review-invite/:token）：看清楚要幫什麼，按一下就接受。 */
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh, useApi } from "@kit/data";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Button, Card, EmptyState, ErrorView, flashText, Icon, LoginPrompt, Screen, SkeletonRows, Text } from "@kit/ui";
import { whenText } from "@shared/time.ts";
import { type HelperInvite, helperWork } from "@shared/walk/order.ts";

export default function HelperPage() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const { viewer } = useSession();
  const { c, sp } = useTheme();
  const { data: d, fail, loading, reload } = useApi<HelperInvite>(viewer ? `/helper-invites/${encodeURIComponent(token)}` : null);
  const [busy, setBusy] = useState(false);
  const accept = async () => {
    setBusy(true);
    try {
      await api("POST", `/helper-invites/${encodeURIComponent(token)}/accept`);
      flashText("接受了，謝謝你幫忙");
      await refresh("/helper-invites", "/me", "/courses", "/orders", "/todos");
    } catch (e) {
      flashText(errorText(e), "bad");
      await reload();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen title="報名審核邀請" up="/home" onRefresh={viewer ? reload : undefined}>
      {!viewer ? (
        <LoginPrompt title="登入後就能接受邀請" body="有人請你幫忙這一堂課，登入以後就看得到是哪一堂。" />
      ) : loading ? (
        <SkeletonRows count={3} />
      ) : !d ? (
        <ErrorView fail={fail!} onRetry={reload} />
      ) : d.state === "used" || d.state === "late" ? (
        <EmptyState icon="time-outline" title={d.state === "used" ? "這個邀請已經有人接受了" : "這個邀請已經過期"} body={`請${d.by}再傳一次新的給你。`} />
      ) : (
        <Card gap={14}>
          <Text variant="title" center lines={3}>
            {d.by}請你幫忙
          </Text>
          <Text variant="headline" center lines={3}>
            「{d.title}」
          </Text>
          <View style={{ gap: sp(10), backgroundColor: c.accentSoft, borderRadius: 14, padding: sp(14) }}>
            <Text bold>這一堂你可以</Text>
            {helperWork(d)
              .split("、")
              .map((t) => (
                <View key={t} style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
                  <Icon name="checkmark-circle" size={22} color={c.accentText} />
                  <Text>{t}</Text>
                </View>
              ))}
            <Text variant="caption" tone="muted">
              課程結束以後會自動收回，不用另外處理。
            </Text>
          </View>
          {d.state === "mine" ? (
            <>
              <Text center>你已經是這一堂的幫手</Text>
              {d.review ? <Button fullWidth label="去審核報名" href="/me/orders?tab=wait" /> : null}
              <Button fullWidth variant="secondary" label="看這門課" href={d.path} />
            </>
          ) : (
            <>
              <Button fullWidth label="接受" loading={busy} onPress={() => void accept()} />
              <Text variant="caption" tone="muted" center>
                {whenText(d.until)}前有效
              </Text>
            </>
          )}
        </Card>
      )}
    </Screen>
  );
}
