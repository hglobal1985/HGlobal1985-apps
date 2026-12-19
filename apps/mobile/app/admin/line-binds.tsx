import { useState } from "react";
import { MemberSheet } from "@/features/people/member-sheet";
import { View } from "react-native";
import { LOCKER_NAME, type LineBindRow } from "@/api/client";
import { dateTime } from "@/features/format";
import { canUseSuperPage } from "@/features/perm/access";
import { useApi, useSession } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, ErrorView, LoadingView, Pill, Screen } from "@/ui";

/**
 * 設定 › LINE 綁定狀況（杜杜龍 2026-12-15，只有超級管理員、只能看）：每位會員綁了哪個 LINE 帳號、什麼時候綁的、用 LINE 存了幾個檔案；
 * 下面另外列出「有儲存櫃但還沒綁定 LINE」的會員。規則見 docs/rules/line-locker.md。
 */
export default function AdminLineBindsScreen() {
  const { member } = useSession();
  const ok = canUseSuperPage(member, "admin/line-binds");
  const [see, setSee] = useState<{ sub: string; name: string } | null>(null);
  const { data, error, reload } = useApi<{ binds: LineBindRow[]; unbound: { memberSub: string; memberName: string }[] }>(ok ? "/admin/line-binds" : null);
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
          <View style={{ flexDirection: "row" }}>
            <Button variant="ghost" label="看這位會員" icon="person-outline" onPress={() => setSee({ sub: b.memberSub, name: b.memberName })} />
          </View>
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
