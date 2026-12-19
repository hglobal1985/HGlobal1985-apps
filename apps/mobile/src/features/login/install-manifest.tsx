import { useEffect } from "react";
import { Platform } from "react-native";
import { router, useGlobalSearchParams, usePathname } from "expo-router";
import { isStandalone, refreshInstallPass } from "@/api/central";
import { useSession } from "@/state/session";

/**
 * 加入主畫面的 App 打開就是已登入（串接指令 2026-12-15.4，三、28 (2)，檢查清單 83）：
 * 會員在瀏覽器已登入時，向會員中心要一張「加入主畫面」用的一次性通行證（24 小時內有效、只能用一次），
 * 把網頁的 manifest 換成 /manifest.webmanifest?t=通行證（伺服器 worker.ts 動態產生，start_url＝/?t=通行證）。
 * 會員按「加入主畫面」時，系統記下這個起始網址；主畫面 App 第一次打開時 session.tsx 兌換成登入、再把 t 從網址拿掉。
 * iPhone 只在網頁載入當下讀 manifest：通行證同時存起來，下次載入時由網頁開頭的小程式先帶上（refreshInstallPass，2026-12-19）。
 * 已經是主畫面 App、測試身分、檢視身份時不做。每次開網頁換一張新的（會員中心一位最多保留 20 張，舊的自動失效）。通行證不寫進日誌。
 */
export function InstallManifest() {
  const { member } = useSession();
  // 畫面路由會把開啟時的 ?t=通行證 留在網址上：兌換用的那份在 central.ts 一載入就記下了，這裡把網址上的拿掉（不留在網址列、分享連結）。
  // 只拿首頁（/?t=）的；其他頁的 t 是別的用途（例如 /locker-join?t=協作邀請鑰匙），不可以動。
  const { t } = useGlobalSearchParams<{ t?: string }>();
  const path = usePathname();
  useEffect(() => {
    if (Platform.OS === "web" && t && path === "/") router.replace("/");
  }, [t, path]);
  const sub = member && !member.demo && !member.viewAs ? member.sub : null;
  useEffect(() => {
    if (Platform.OS !== "web" || !sub || isStandalone() || typeof document === "undefined") return;
    let alive = true;
    void refreshInstallPass().then((code) => {
      if (!alive || !code) return;
      // 正式站的 <link rel="manifest"> 是打包時（embed-static.mjs）加的；萬一沒有就自己補一個。
      let link = document.querySelector('link[rel="manifest"]');
      if (!link) {
        link = document.createElement("link");
        link.setAttribute("rel", "manifest");
        document.head.appendChild(link);
      }
      link.setAttribute("href", `/manifest.webmanifest?t=${encodeURIComponent(code)}`);
    });
    return () => {
      alive = false;
    };
  }, [sub]);
  return null;
}
