import { Redirect } from "expo-router";

/**
 * 審核詳細頁已永久移除（杜杜龍 2026-12-19：審核只剩「退回」「通過」兩個按鈕）。
 * 舊的推播、Email 連結（/admin/orders/報名編號）一律轉到報名審核清單，在那裡直接按退回／通過。
 */
export default function OldOrderDetail() {
  return <Redirect href="/admin/orders" />;
}
