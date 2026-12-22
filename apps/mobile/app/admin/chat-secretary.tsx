import { useState } from "react";
import { View } from "react-native";
import { api, CHAT_SECRETARY_NAME, type ChatSecretaries } from "@/api/client";
import { MemberPicker, type PickedPerson } from "@/features/assist/member-picker";
import { ChatAvatar } from "@/features/chat/chat-ui";
import { canUseSuperPage } from "@/features/perm/access";
import { useApi, useSession } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, ErrorView, LoadingView, NoticeBox, Screen } from "@/ui";
import { flashText } from "@/ui/flash-notice";

/**
 * 聊天秘書（杜杜龍 2026-12-18，聊天第二階段）：指定哪些會員擔任「寰宇總部祕書」。
 * 杜杜龍 2026-12-21：可以設定多人，大家共用同一個秘書信箱；秘書彼此看得到每一則是誰傳的，會員看不到。
 * 會員和秘書的對話跟著「秘書」這個角色，換人或加人之後都看得到全部紀錄、可以接著回。
 * 加人、拿掉都是按了就生效（不用另外按儲存）；至少要留一位。
 */
export default function ChatSecretaryScreen() {
  const { member } = useSession();
  const ok = canUseSuperPage(member, "admin/chat-secretary");
  const { data, error, reload } = useApi<ChatSecretaries>(ok ? "/admin/chat-secretary" : null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!ok) return <Screen><EmptyState icon="lock-closed-outline" title="只有杜杜龍可以設定" /></Screen>;
  if (!data) return <Screen>{error ? <ErrorView message={error} onRetry={reload} /> : <LoadingView />}</Screen>;
  const run = async (body: Record<string, string>, done: string) => {
    setBusy(true);
    try {
      await api("PUT", "/admin/chat-secretary", body);
      flashText(done);
      reload();
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const pick = (p: PickedPerson) => {
    setPicking(false);
    const name = p.legalName || p.name;
    if (list.some((x) => x.sub === p.memberId)) return flashText(`${name}已經是秘書了`);
    void run({ add: p.memberId, name }, `已加入${name}擔任秘書`);
  };
  const list = data.secretaries ?? [];
  return (
    <Screen>
      <Card>
        <AppText variant="headline">目前的{CHAT_SECRETARY_NAME}（{list.length} 位）</AppText>
        {list.length ? (
          list.map((s) => (
            <View key={s.sub} style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
              <ChatAvatar url={s.avatarUrl} name={s.name} size={48} />
              <AppText style={{ flex: 1, fontSize: 18, fontWeight: "700" }} numberOfLines={1}>{s.name}</AppText>
              <Button variant="cancel" label="拿掉" disabled={busy || list.length <= 1} onPress={() => void run({ remove: s.sub }, `已拿掉${s.name}`)} />
            </View>
          ))
        ) : (
          <NoticeBox tone="warning" text="還沒有指定秘書：會員寫給秘書的訊息會先留著，指定之後就看得到。" />
        )}
        {list.length === 1 ? <AppText variant="caption" tone="muted">至少要留一位秘書，所以只有一位時「拿掉」是灰色的。</AppText> : null}
        <Button label={list.length ? "新增一位秘書" : "指定秘書"} icon="person-add-outline" disabled={busy} onPress={() => setPicking(true)} fullWidth />
      </Card>
      <Card>
        <AppText style={{ fontWeight: "700" }}>說明</AppText>
        <AppText tone="muted">・每位會員的聊天頁「全部」最上面，固定有一列「{CHAT_SECRETARY_NAME}」，不能取消。</AppText>
        <AppText tone="muted">・可以設定多位秘書，大家共用同一個「寰宇總部廣播系統」：每位秘書聊天頁最上面都有這一列，看得到所有會員寫給秘書的訊息，誰都可以回。</AppText>
        <AppText tone="muted">・秘書彼此看得到每一則是哪一位秘書傳的（訊息上方的小字）；會員看到的名字一律是「{CHAT_SECRETARY_NAME}」，看不到是誰在回。</AppText>
        <AppText tone="muted">・會員寫給秘書時，每一位秘書都會收到推播。</AppText>
        <AppText tone="muted">・加人、拿掉之後，舊的對話紀錄全部保留。</AppText>
      </Card>
      {picking ? <MemberPicker title="選一位會員擔任秘書" onClose={() => setPicking(false)} onPick={pick} /> : null}
    </Screen>
  );
}
