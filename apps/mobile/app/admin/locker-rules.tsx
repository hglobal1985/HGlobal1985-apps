import { View } from "react-native";
import { LOCKER_NAME } from "@/api/client";
import { LOCKER_RULES } from "@/features/locker/locker-rules";
import { lockerGateRank } from "@/features/locker/locker-quota";
import { canUseSuperPage } from "@/features/perm/access";
import { useApi, useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { space } from "@/theme/tokens";
import { AppText, EmptyState, Fold, Screen } from "@/ui";

/**
 * 設定 › Line儲存櫃規則（超級管理員；杜杜龍 2026-12-12「彙整所有規則與我的要求讓我查看，不需要修改功能」）。
 * 這一頁只能看；規則文字在 features/locker/locker-rules.ts，數值（獎銜門檻、單檔上限、空間上限）讀目前的設定。
 */
export default function LockerRulesScreen() {
  const { member } = useSession();
  const { config } = useUiConfig();
  const can = canUseSuperPage(member, "admin/locker-rules");
  const ranks = useApi<{ code: string; name: string }[]>(can ? "/ranks" : null);
  if (!can)
    return (
      <Screen header={false}>
        <EmptyState icon="lock-closed-outline" title={`只有超級管理員可以看${LOCKER_NAME}規則`} />
      </Screen>
    );
  const app = config.app;
  const rankList = Array.isArray(ranks.data) ? ranks.data : [];
  const gate = lockerGateRank(app.lockerMinRank, app.lockerTiers, rankList);
  const minRank = rankList.find((r) => r.code === gate)?.name || "白金";
  const fill = (t: string) => t.replace(/\{minRank\}/g, minRank).replace(/\{fileMax\}/g, String(app.lockerFileMaxMb));
  return (
    <Screen header={false}>
      <AppText variant="caption" tone="muted">
        這一頁只能看、不能改。這裡彙整了{LOCKER_NAME}目前所有的規則（收訊、綁定、回覆、重複檔案、網址、瀏覽權限…）。要調整獎銜門檻、壓縮與上限，請到「{LOCKER_NAME}設定」。
      </AppText>
      {LOCKER_RULES.map((g) => (
        <Fold key={g.title} title={g.title} subtitle={fill(g.subtitle)}>
          <View style={{ gap: space.sm }}>
            {g.items.map((it, i) => (
              <View key={i} style={{ flexDirection: "row", gap: space.xs }}>
                <AppText variant="callout" tone="muted">
                  {i + 1}.
                </AppText>
                <AppText variant="callout" style={{ flex: 1 }}>
                  {fill(it)}
                </AppText>
              </View>
            ))}
          </View>
        </Fold>
      ))}
    </Screen>
  );
}
