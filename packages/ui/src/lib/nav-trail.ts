import { router, useGlobalSearchParams, usePathname } from "expo-router";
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
 * 返回＝回到真正的上一頁，不是上一個操作步驟（杜杜龍 2026-12-17 永久；同日改成全站自動，不必每一頁各自處理）。
 *
 * 全站只有兩種換網址：①「前往下一頁」（瀏覽器多一筆紀錄）；②「原地取代」（切標籤、切分頁、改篩選、登入後轉址…，
 * 程式寫 router.replace／router.setParams，瀏覽器不多紀錄）。這裡直接盯著瀏覽器的「原地取代」動作：
 * 只要是原地取代，下一筆就取代紀錄裡目前這一筆、不多記一步。所以任何頁面、未來的新頁面都自動正確，
 * 不需要再各自呼叫什麼。規則只剩一條：**同一頁裡的切換一律用 replace／setParams，不可以用 push**（tests/back-rule.test.ts 會檢查）。
 */
let swapFrom: string | null = null; // 被原地取代掉的那個網址
let swapTimer: ReturnType<typeof setTimeout> | undefined;
function noteSwap(from: string): void {
  swapFrom = from;
  clearTimeout(swapTimer);
  swapTimer = setTimeout(() => (swapFrom = null), 3000); // 換頁沒有發生就作廢，不影響之後真的換頁
}
if (web && typeof history !== "undefined" && typeof location !== "undefined") {
  const orig = history.replaceState.bind(history);
  history.replaceState = (data: unknown, unused: string, url?: string | URL | null) => {
    try {
      if (url != null) {
        const next = new URL(String(url), location.href);
        const from = location.pathname + location.search;
        if (next.pathname + next.search !== from) noteSwap(swapFrom ?? from); // 連續取代（轉址再轉址）：記最早被取代的那一個
      }
    } catch {
      /* 網址看不懂就當作沒有換 */
    }
    orig(data, unused, url);
  };
}
/** 這次載入之後實際走過的頁面（只在記憶體，重新載入就清空）：用來判斷 App 自己的「上一頁」是不是真的上一頁。 */
let live: string[] = [];
/** 記下現在這個網址。 */
export function noteNav(url: string): void {
  if (!web || /^\/preview(\/|$)/.test(url)) return;
  const t = read();
  // 原地取代：只有「被取代的那一頁」真的是紀錄的最後一筆才拿掉（轉址太快、那一頁還沒記到時，不可以誤刪真正的上一頁）
  const from = swapFrom;
  swapFrom = null;
  if (from !== null && from !== url && t[t.length - 1] === from) t.pop();
  if (from !== null && from !== url && live[live.length - 1] === from) live.pop();
  write(trailPush(t, url));
  live = trailPush(live, url).slice(-MAX);
}
/** 沒有上一頁可回時：回傳這個分頁實際走過的上一個網址（並把目前這一頁從紀錄拿掉）；沒有紀錄回 null。 */
export function trailBack(current: string): string | null {
  const r = trailPrev(read(), current);
  write(r.trail);
  return r.prev;
}
/** 網頁版：這次載入之後、走進目前這一頁之前的那一頁（沒有或不是網頁版回 null）。聊天室返回用來判斷能不能直接用瀏覽器上一頁（杜杜龍 2026-12-18）。 */
export function livePrev(): string | null {
  if (!web || typeof location === "undefined") return null;
  return trailPrev(live, location.pathname + location.search).prev;
}
/**
 * 全站「離開這一頁、回上一頁」的唯一做法（杜杜龍 2026-12-17：返回＝回到真正的上一頁，不要每一頁各寫各的）。
 * ①這次載入之後真的從別頁走進來 → 用 App 的上一頁（畫面位置都還在）；
 * ②沒有（分享網址直接進來、分頁放太久被瀏覽器重新載入、底部選單的頁面）→ 回這個分頁實際走過的上一頁；
 * ③連紀錄都沒有 → 去 fallback（這一頁預設的上一層）。
 * hard＝第②③種用整頁換頁（食譜、相簿頁：導覽套件的 replace 在手機上會被彈回來）。
 */
export function leavePage(fallback: string, opt: { hard?: boolean; skipHistory?: boolean } = {}): void {
  const here = web && typeof location !== "undefined" ? location.pathname + location.search : "";
  const cameFromPage = !web || trailPrev(live, here).prev !== null;
  if (!opt.skipHistory && cameFromPage) {
    // 網頁版直接用瀏覽器的上一頁：底部選單的頁面（我、通知…）用 App 的 router.back() 會跳回首頁，不是真正的上一頁。
    if (web && typeof window !== "undefined") return window.history.back();
    if (router.canGoBack()) return router.back();
  }
  const to = (opt.skipHistory || !here ? null : trailBack(here)) ?? fallback;
  if (opt.hard && web && typeof window !== "undefined") return window.location.replace(to);
  router.replace(to as never);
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
