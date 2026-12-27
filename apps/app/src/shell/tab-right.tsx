/**
 * 分頁第一頁工具列右邊的按鈕（伺服器先畫的外框 stage/view/frame.ts 要一樣，換手時才不會跳）。
 * 靜音鈕不用放：每一條工具列的最右邊都有（@kit/ui 的 TopBar）。
 */
import { TopBarButton } from "@kit/ui";

/** 首頁：搜尋。 */
export const TabRight = () => <TopBarButton label="搜尋" icon="search" href="/find" tone="text" />;
/** 我的：設定。 */
export const MeRight = () => <TopBarButton label="設定" icon="settings-outline" href="/me/settings" tone="text" />;
