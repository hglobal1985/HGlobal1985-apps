import { useState } from "react";
import { View } from "react-native";
import { api, CHAT_SECRETARY_NAME, type ChatSecretaryInfo } from "@/api/client";
import { MemberPicker, type PickedPerson } from "@/features/assist/member-picker";
import { ChatAvatar } from "@/features/chat/chat-ui";
import { canUseSuperPage } from "@/features/perm/access";
import { useApi, useSession } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, ErrorView, LoadingView, NoticeBox, Screen } from "@/ui";
import { flashText } from "@/ui/flash-notice";

/**
 * 聊天秘書（杜杜龍 2026-12-18，聊天第二階段）：指定哪一位會員擔任「寰宇總部秘書」。
 * 秘書只有一位，可以隨時換人；會員和秘書的對話是跟著「秘書」這個角色，換人之後新秘書看得到全部紀錄、可以接著回。
 * 選了就生效（不用另外按儲存）。
 */
export default function ChatSecretaryScreen() {
  const { member } = useSession();
  const ok = canUseSuperPage(member, "admin/chat-secretary");
  const { data, error, reload } = useApi<{ secretary: ChatSecretaryInfo | null }>(ok ? "/admin/chat-secretary" : null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!ok) return <Screen><EmptyState icon="lock-closed-outline" title="只有杜杜龍可以設定" /></Screen>;
  if (!data) return <Screen>{error ? <ErrorView message={error} onRetry={reload} /> : <LoadingView />}</Screen>;
  const pick = async (p: PickedPerson) => {
    setPicking(false);
    setBusy(true);
    try {
      await api("PUT", "/admin/chat-secretary", { sub: p.memberId, name: p.legalName || p.name });
      flashText(`已改由${p.legalName || p.name}擔任秘書`);
      reload();
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const s = data.secretary;
  return (
    <Screen>
      <Card>
        <AppText variant="headline">目前的{CHAT_SECRETARY_NAME}</AppText>
        {s ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
            <ChatAvatar url={s.avatarUrl} name={s.name} size={56} />
            <AppText style={{ flex: 1, fontSize: 18, fontWeight: "700" }} numberOfLines={1}>{s.name}</AppText>
          </View>
        ) : (
          <NoticeBox tone="warning" text="還沒有指定秘書：會員寫給秘書的訊息會先留著，指定之後就看得到。" />
        )}
        <Button label={s ? "換一位會員擔任" : "指定秘書"} icon="swap-horizontal-outline" disabled={busy} onPress={() => setPicking(true)} fullWidth />
      </Card>
      <Card>
        <AppText style={{ fontWeight: "700" }}>說明</AppText>
        <AppText tone="muted">・每位會員的聊天頁「全部」最上面，固定有一列「{CHAT_SECRETARY_NAME}」，不能取消。</AppText>
        <AppText tone="muted">・擔任秘書的會員，聊天頁最上面那一列會變成「秘書信箱」，裡面是所有會員寫給秘書的訊息。</AppText>
        <AppText tone="muted">・會員看到的名字一律是「{CHAT_SECRETARY_NAME}」，不會顯示是誰在回。</AppText>
        <AppText tone="muted">・換人之後，舊的對話紀錄全部保留，新秘書可以接著回；系統會記下每一則是誰回的。</AppText>
      </Card>
      {picking ? <MemberPicker title="選一位會員擔任秘書" onClose={() => setPicking(false)} onPick={(p) => void pick(p)} /> : null}
    </Screen>
  );
}
