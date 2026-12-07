import { View } from "react-native";
import { isUpgradingMessage } from "../../../server-shared/src/upgrading";
import { LoadingSapling } from "./loading-sapling";
import { Button } from "./button";
import { EmptyState } from "./empty-state";
import { UpgradingView } from "./upgrading-view";

export function LoadingView() {
  return (
    <View style={{ alignItems: "center" }}>
      <LoadingSapling />
    </View>
  );
}

/**
 * 整頁讀取失敗（杜杜龍 2026-12-07 改）：
 * - 網站這邊暫時回不出結果（升級中這一類訊息、沒有原因、連線失敗但裝置有網路）＋登入失效（請先登入…，通常是部署更新期間連線被重置）
 *   → 一律顯示共用的「網站正在升級中，請3分鐘後再試」升級動畫畫面（UpgradingView）。
 * - 只有「找不到」「沒有權限」「目前沒有連上網路」這種有明確原因的白話訊息，才顯示「暫時無法載入」＋原因。
 * compact：放在面板、分頁裡的小區塊。
 */
const isAuthMessage = (m: string) => /請先登入|登入已過期|重新登入|unauthenticated|reauth/i.test(m);
export function ErrorView({ message, onRetry, compact }: { message: string | null | undefined; onRetry?: () => void; compact?: boolean }) {
  const m = message ?? "";
  if (isUpgradingMessage(m) || isAuthMessage(m)) return <UpgradingView onRetry={onRetry} compact={compact} />;
  return (
    <EmptyState
      icon="cloud-offline-outline"
      title="暫時無法載入"
      body={m}
      action={onRetry ? <Button variant="secondary" label="重新整理" icon="refresh" onPress={onRetry} /> : undefined}
    />
  );
}
