/**
 * 讀不到資料時的畫面。把 useApi 的 fail 交給它，它自己判斷該說什麼：
 *   網站部署中、伺服器忙、會員中心沒回答 → 「網站正在升級中，請3分鐘後再試」
 *   手機沒有網路 → 請檢查網路；其他 → 伺服器說的原因。
 */
import { View } from "react-native";
import { OFFLINE_MSG, UPGRADING_HINT, UPGRADING_TITLE } from "../../../shared/src/errors.ts";
import type { RequestError } from "../data/errors.ts";
import { useTheme } from "../theme/theme.tsx";
import { Button } from "./button.tsx";
import { EmptyState } from "./empty-state.tsx";
import { Text } from "./text.tsx";

export function ErrorView({ fail, message, onRetry, compact }: { fail?: RequestError | null; message?: string | null; onRetry?: () => void; compact?: boolean }) {
  if (fail?.upgrading) return <UpgradingView onRetry={onRetry} compact={compact} />;
  // 已經沒有了的東西，再試幾次都一樣：不放「再試一次」
  const over = fail?.code === "gone";
  const offline = fail?.offline || message === OFFLINE_MSG;
  return <EmptyState compact={compact} icon={offline ? "cloud-offline-outline" : over ? "person-remove-outline" : "alert-circle"} title={offline ? "現在沒有網路" : (message ?? fail?.message ?? "這裡暫時打不開")} body={offline ? OFFLINE_MSG : undefined} action={onRetry && !over ? <Button label="再試一次" variant="secondary" icon="refresh" onPress={onRetry} /> : undefined} />;
}
/** 網站升級中（部署更新、暫時忙線）。 */
export function UpgradingView({ onRetry, compact }: { onRetry?: () => void; compact?: boolean }) {
  const { sp } = useTheme();
  return (
    <View style={{ gap: sp(4) }}>
      <EmptyState compact={compact} icon="hg-seedling" title={UPGRADING_TITLE} body={UPGRADING_HINT} action={onRetry ? <Button label="再試一次" variant="secondary" icon="refresh" onPress={onRetry} /> : undefined} />
    </View>
  );
}
/** 小區塊讀不到：一行字＋再試一次，不要整塊消失。 */
export function ErrorLine({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { sp } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8), paddingVertical: sp(8) }}>
      <Text variant="callout" tone="muted" style={{ flex: 1 }}>
        {message}
      </Text>
      {onRetry ? <Button size="small" variant="secondary" label="再試一次" onPress={onRetry} /> : null}
    </View>
  );
}
