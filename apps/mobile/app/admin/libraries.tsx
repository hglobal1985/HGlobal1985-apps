import * as Clipboard from "expo-clipboard";
import { useState } from "react";
import { View } from "react-native";
import { api } from "@/api/client";
import { confirmDanger } from "@/features/confirm";
import { useApi, useSession } from "@/state/session";
import { canUseSuperPage } from "@/features/perm/access";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, ErrorView, ListRow, LoadingView, Screen, Section, Fold, EmptyState } from "@/ui";
import { flashText } from "@/ui/flash-notice";

type Row = { sub: string; number: string; title: string; owner: string; views: number; books: number };

/** 書櫃管理（超級管理員，杜杜龍 2026-11-17）：產生「我的書櫃」邀請網址（24 小時、一次有效）、查看與移除書櫃。 */
function AdminLibrariesInner() {
  const { data, error, loading, reload } = useApi<Row[]>("/admin/libraries");
  const [invite, setInvite] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const make = async () => {
    setBusy(true);
    try {
      const r = await api<{ code: string }>("POST", "/admin/library-invites");
      const link = `https://learn.hglobal1985.com/library-invite/${r.code}`;
      setInvite(link);
      await Clipboard.setStringAsync(link).catch(() => undefined);
      flashText("邀請網址已複製");
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen header={false}>
      <Fold title="指定書櫃擁有者">
        <AppText variant="callout" tone="muted">
          產生一個 24 小時有效、只能一個人使用的邀請網址，傳給要擁有「我的書櫃」的會員；對方登入後按「接受」，書櫃網址就是他在會員中心的會員編號。
        </AppText>
        <Button label="產生邀請網址" icon="link-outline" onPress={make} disabled={busy} fullWidth />
        {invite ? (
          <AppText variant="callout" selectable style={{ fontWeight: "700" }}>
            {invite}
          </AppText>
        ) : null}
      </Fold>
      <Section fold title="已建立的書櫃">
        {loading && !data ? <LoadingView /> : null}
        {error && !data ? <ErrorView message={error} onRetry={reload} /> : null}
        {data && !data.length ? <AppText variant="callout" tone="muted">還沒有人。</AppText> : null}
        {data?.length ? (
          <Card style={{ paddingVertical: 0 }}>
            {data.map((r) => (
              <ListRow key={r.sub} icon="library-outline" title={`${r.owner}｜/${r.number}/bookcase`} subtitle={`${r.title}　${r.books} 本書　${r.views} 次翻閱`} onPress={async () => { if (await confirmDanger("移除書櫃", `確定移除 ${r.owner} 的書櫃？裡面所有書架與書都會刪除，無法復原。`, "移除")) { await api("DELETE", `/admin/libraries/${r.sub}`).catch((e) => flashText((e as Error).message)); reload(); } }} />
            ))}
          </Card>
        ) : null}
        <View style={{ height: space.md }} />
        <AppText variant="caption" tone="muted">
          點一列可以移除該書櫃。
        </AppText>
      </Section>
    </Screen>
  );
}

/** 沒有權限的人（訪客、一般會員）直接看到說明，不載入內容（杜杜龍 2026-12-12 健康檢查：原本會顯示空的設定畫面或「網站正在升級中」）。 */
export default function AdminLibraries() {
  const { member } = useSession();
  if (!canUseSuperPage(member, "admin/libraries"))
    return (
      <Screen header={false}>
        <EmptyState icon="lock-closed-outline" title="只有超級管理員可以使用「書櫃管理」" />
      </Screen>
    );
  return <AdminLibrariesInner />;
}
