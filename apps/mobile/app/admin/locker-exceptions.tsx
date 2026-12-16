import { View } from "react-native";
import { canUseSuperPage } from "@/features/perm/access";
import { useApi, useSession } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, EmptyState, Fold, LoadingView, Screen } from "@/ui";

type Row = { memberSub: string; memberName: string; level: string; levelTitle: string; levelSub: string; rule: string };

/**
 * 設定 › 儲存櫃權限例外（超級管理員；杜杜龍 2026-12-16「列入設定頁讓我可以查看例外的設定，不需要修改功能，純檢視即可」）。
 * 寰宇創辦人從 LINE 傳來的檔案一律不問「誰看得到」，直接存、固定「寰宇白金以上」。名單讀後端 founders 設定。
 */
export default function LockerExceptionsScreen() {
  const { member } = useSession();
  const can = canUseSuperPage(member, "admin/locker-exceptions");
  const res = useApi<{ rows: Row[] }>(can ? "/admin/locker-exceptions" : null);
  if (!can)
    return (
      <Screen header={false}>
        <EmptyState icon="lock-closed-outline" title="只有超級管理員可以看權限例外" />
      </Screen>
    );
  if (!res.data) return <LoadingView />;
  const rows = res.data.rows || [];
  return (
    <Screen header={false}>
      <AppText variant="caption" tone="muted">
        這一頁只能看、不能改。下面的會員從 LINE 傳檔案時不會被問「誰看得到」。
      </AppText>
      {rows.length === 0 ? (
        <EmptyState icon="people-outline" title="目前沒有例外的會員" />
      ) : (
        rows.map((r) => (
          <Fold key={r.memberSub} title={r.memberName} subtitle={`誰看得到：${r.levelTitle}`} defaultOpen>
            <View style={{ gap: space.xs }}>
              <AppText variant="callout">1. {r.rule}</AppText>
              <AppText variant="callout">
                2. 誰看得到：一律「{r.levelTitle}」（{r.levelSub}）
              </AppText>
              <AppText variant="callout">3. 從 App 上傳時照常詢問</AppText>
            </View>
          </Fold>
        ))
      )}
    </Screen>
  );
}
