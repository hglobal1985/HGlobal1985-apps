/** 網站剛更新，這個分頁要的舊檔案已經不在了：重新載入一次。兩分鐘內最多一次，免得一直轉。 */
import { tabKv } from "../store/kv";

const KEY = "hg:reloaded-at";
export function reloadOnce(): boolean {
  if (!navigator.onLine || Date.now() - Number(tabKv.get(KEY) ?? 0) < 120_000) return false;
  tabKv.set(KEY, String(Date.now()));
  window.location.reload();
  return true;
}
