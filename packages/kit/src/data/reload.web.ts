/** 網站剛更新，這個分頁要的舊檔案已經不在了：重新載入一次。兩分鐘內最多一次，免得一直轉。 */
import { tabKv } from "../store/kv";

/** 上一次自己重新載入是什麼時候（記在這個分頁）；「網站健康」用它數救回來幾次。 */
export const RELOADED = "hg:reloaded-at";
export function reloadOnce(): boolean {
  if (!navigator.onLine || Date.now() - Number(tabKv.get(RELOADED) ?? 0) < 120_000) return false;
  tabKv.set(RELOADED, String(Date.now()));
  window.location.reload();
  return true;
}
