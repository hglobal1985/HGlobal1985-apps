import { useGlobalSearchParams, usePathname } from "expo-router";
import { useEffect } from "react";
import { Platform } from "react-native";
import { trailPrev, trailPush } from "./nav-trail-core";

/**
 * 「走過的頁面」紀錄（杜杜龍 2026-12-17 回報：在儲存櫃檔案頁停久一點再按返回，會跳到「檔案與相簿」而不是原本進來的那一頁）。
 *
 * 原因：手機瀏覽器會把放著不動的分頁暫時收起來，回來時整頁重新載入。重新載入後 App 自己的「上一頁」紀錄就空了，
 * 返回鍵只好去每一頁寫死的預設上一層（檔案頁寫的是「檔案與相簿」），和使用者實際怎麼走進來的無關。
 *
 * 做法：把這個分頁走過的網址記在 sessionStorage（重新載入不會消失、關掉分頁才清掉）。返回鍵沒有上一頁可回時，
 * 先回這份紀錄裡的上一個網址（＝實際點進來的那一頁，連「我」頁開著哪一格、儲存櫃在哪個資料夾都一樣），沒有紀錄才用預設上一層。
 * 只有網頁版需要；App 版不受影響。
 */
const KEY = "nav-trail-v1";
const MAX = 40;
const web = Platform.OS === "web" && typeof sessionStorage !== "undefined";
const read = (): string[] => {
  if (!web) return [];
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};
const write = (t: string[]) => {
  if (!web) return;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(t.slice(-MAX)));
  } catch {
    /* 存不進去就算了，退回預設上一層 */
  }
};
/**
 * 下一次換頁是「同一頁裡切標籤」（例如設定功能頁上方的同組分頁），不是真的去下一頁（杜杜龍 2026-12-17 回報：
 * 切了幾個標籤後按返回，一直在標籤之間來回、永遠回不到上一頁）：新網址取代紀錄裡目前這一筆，不多記一步。
 */
let swapNext = false;
export function noteSwap(): void {
  swapNext = true;
  setTimeout(() => (swapNext = false), 3000); // 換頁沒有發生（被未儲存提醒擋下…）就作廢，不影響之後真的換頁
}
/** 記下現在這個網址。 */
export function noteNav(url: string): void {
  if (!web || /^\/preview(\/|$)/.test(url)) return;
  const t = read();
  if (swapNext && t.length && t[t.length - 1] !== url) {
    swapNext = false;
    t.pop();
  }
  write(trailPush(t, url));
}
/** 沒有上一頁可回時：回傳這個分頁實際走過的上一個網址（並把目前這一頁從紀錄拿掉）；沒有紀錄回 null。 */
export function trailBack(current: string): string | null {
  const r = trailPrev(read(), current);
  write(r.trail);
  return r.prev;
}

/** 放在根版面一次：每次換頁、網址參數改變都記一筆。 */
export function NavTrailRecorder(): null {
  const path = usePathname();
  const params = useGlobalSearchParams();
  const key = JSON.stringify(params);
  useEffect(() => {
    if (!web || typeof location === "undefined") return;
    // 晚一點點再讀網址：畫面換頁的當下，瀏覽器網址列還沒更新（原本會記到上一頁的網址、慢一步，杜杜龍 2026-12-17 回報返回在兩頁之間來回的原因）。
    const id = setTimeout(() => noteNav(location.pathname + location.search), 80);
    return () => clearTimeout(id);
  }, [path, key]);
  return null;
}
