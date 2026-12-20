import { useState } from "react";
import { MemberSheet } from "@/features/people/member-sheet";
import { View } from "react-native";
import { api, LOCKER_NAME, type LineBindRow } from "@/api/client";
import { confirmSheet } from "@/features/confirm";
import { flashText } from "@/ui/flash-notice";
import { dateTime } from "@/features/format";
import { canUseSuperPage } from "@/features/perm/access";
import { useApi, useSession } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, ErrorView, LoadingView, Pill, Screen } from "@/ui";

/**
 * 設定 › LINE 綁定狀況（杜杜龍 2026-12-15，只有超級管理員；2026-12-20 加「代為解除綁定」，創辦人除外）：每位會員綁了哪個 LINE 帳號、什麼時候綁的、用 LINE 存了幾個檔案；
 * 下面另外列出「有儲存櫃但還沒綁定 LINE」的會員。規則見 docs/rules/line-locker.md。
 */
export default function AdminLineBindsScreen() {
  const { member } = useSession();
  const ok = canUseSuperPage(member, "admin/line-binds");
  const [see, setSee] = useState<{ sub: string; name: string } | null>(null);
  const [busy, setBusy] = useState("");
  const { data, error, reload } = useApi<{ binds: LineBindRow[]; unbound: { memberSub: string; memberName: string }[] }>(ok ? "/admin/line-binds" : null);
  // 代替會員解除 LINE 綁定（杜杜龍 2026-12-20）：已存的檔案不受影響；解除後 LINE 登入的自動綁定不會再綁回去，會員要自己按綁定連結。
  const unbind = async (b: LineBindRow) => {
    if (!(await confirmSheet({ title: `解除「${b.memberName}」的 LINE 綁定？`, message: "解除後，他用 LINE 傳的東西不會再存進雲頻道（已經存好的檔案不受影響）。之後他可以自己再綁定。", confirmLabel: "解除綁定", danger: true }))) return;
    setBusy(b.memberSub);
    try {
      await api("DELETE", `/admin/line-binds/${encodeURIComponent(b.memberSub)}`);
      flashText(`已解除「${b.memberName}」的 LINE 綁定`);
      reload();
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy("");
    }
  };
  if (!ok) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以使用" /></Screen>;
  if (!data) return <Screen header={false}>{error ? <ErrorView message={error} onRetry={reload} /> : <LoadingView />}</Screen>;
  return (
    <Screen header={false}>
      <AppText variant="headline">已綁定 LINE（{data.binds.length}）</AppText>
      <AppText variant="caption" tone="muted">綁定一律用官方帳號回覆的連結。這個 LINE 已經綁在別人身上時會先確認才改綁；創辦人的綁定任何人都不能改。</AppText>
      {!data.binds.length ? <EmptyState icon="chatbubble-ellipses-outline" title="還沒有人綁定 LINE" /> : null}
      {data.binds.map((b) => (
        <Card key={`${b.memberSub}:${b.lineName}:${b.boundAt}`}>
          <View style={{ flexDirection: "row", gap: space.sm, alignItems: "center", flexWrap: "wrap" }}>
            <AppText variant="headline" style={{ flexShrink: 1 }} numberOfLines={1}>{b.memberName}</AppText>
            {b.founder ? <Pill label="創辦人・綁定鎖定" tone="warning" /> : null}
            {!b.numberOwn ? <Pill label="還沒自己輸入會員編號" tone="danger" /> : null}
          </View>
          <AppText>LINE 名稱：{b.lineName || "（沒有名稱）"}</AppText>
          <AppText variant="caption" tone="muted">綁定時間：{dateTime(b.boundAt)}・用 LINE 存了 {b.items} 個檔案{b.lastAt ? `・最近一次 ${dateTime(b.lastAt)}` : ""}</AppText>
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            <Button variant="ghost" label="看這位會員" icon="person-outline" onPress={() => setSee({ sub: b.memberSub, name: b.memberName })} />
            <Button variant="ghost" label="代為解除綁定" icon="unlink-outline" disabled={b.founder || !!busy} loading={busy === b.memberSub} onPress={() => void unbind(b)} />
          </View>
          {b.founder ? <AppText variant="caption" tone="muted">寰宇創辦人的 LINE 綁定永久不可改，不能解除。</AppText> : null}
        </Card>
      ))}
      <AppText variant="headline">有{LOCKER_NAME}但還沒綁定 LINE（{data.unbound.length}）</AppText>
      {data.unbound.map((u) => (
        <Card key={u.memberSub}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
            <AppText style={{ flex: 1 }} numberOfLines={1}>{u.memberName}</AppText>
            <Button variant="ghost" label="看這位會員" onPress={() => setSee({ sub: u.memberSub, name: u.memberName })} />
          </View>
        </Card>
      ))}
      {see ? <MemberSheet sub={see.sub} name={see.name} onClose={() => setSee(null)} /> : null}
    </Screen>
  );
}
