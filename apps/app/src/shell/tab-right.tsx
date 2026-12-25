/** 分頁第一頁工具列右邊：搜尋、通知（伺服器先畫的外框 stage/view/frame.ts 要一樣，換手時才不會跳）。 */
import { useApi } from "@kit/data";
import { useViewer } from "@kit/session";
import { MusicButton, TopBarButton } from "@kit/ui";

export function Bell() {
  const viewer = useViewer();
  const { data } = useApi<{ n: number }>(viewer ? "/notices/pulse" : null);
  return <TopBarButton label="通知" icon="notifications-outline" href="/chat?tab=notices" badge={data?.n || undefined} tone="text" />;
}
/** 首頁：背景音樂的開關放最左邊，後台沒開時整顆不出現，其他兩顆也不會移動。 */
export const TabRight = () => (
  <>
    <MusicButton />
    <TopBarButton label="搜尋" icon="search" href="/find" tone="text" />
    <Bell />
  </>
);
/** 我的：背景音樂、設定。 */
export const MeRight = () => (
  <>
    <MusicButton />
    <TopBarButton label="設定" icon="settings-outline" href="/me/settings" tone="text" />
  </>
);
