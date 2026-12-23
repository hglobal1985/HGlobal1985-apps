import type { InAppInfo } from "../../../server-shared/src/in-app-ua";

/**
 * 請系統瀏覽器開啟目前這一頁。LINE 認得網址參數 openExternalBrowser=1；Android 其他 App 用 Chrome 的 intent 網址；
 * iPhone 其他 App 試 x-safari-https，不行就複製網址（回傳 "copied" 讓畫面提示「請貼到 Safari」）。
 */
export function openInSystemBrowser(info: InAppInfo): "copied" | undefined {
  const u = new URL(window.location.href);
  // 杜杜龍 2026-11-17：從內建瀏覽器改開時，主分頁（學習中、通知、設定、全部課程清單）一律改進首頁；課程頁、系列頁、中心頁這類可分享的內容頁維持原頁面。
  if (["/learning", "/notices", "/me"].includes(u.pathname) || (u.pathname === "/courses" && !u.search)) {
    u.pathname = "/";
    u.search = "";
    u.hash = "";
  }
  if (info.app === "LINE") {
    u.searchParams.set("openExternalBrowser", "1");
    window.location.href = u.toString();
    return undefined;
  }
  if (!info.ios) {
    window.location.href = `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(u.toString())};end`;
    return undefined;
  }
  window.location.href = `x-safari-${u.toString()}`;
  void navigator.clipboard?.writeText(u.toString()).catch(() => undefined);
  return "copied";
}
