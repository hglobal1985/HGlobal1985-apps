import { Platform } from "react-native";

/**
 * 禁止網頁「下拉重新整理」（杜杜龍 2026-12-02）：不安裝共用的下拉重新整理手勢，並且告訴瀏覽器頁面到頂端往下拉也不要觸發它自己的重新整理／回彈
 * （overscroll-behavior）。要重新整理請用瀏覽器的重新整理鈕。回傳解除函式。
 */
export function installNoPullRefresh(): () => void {
  if (Platform.OS !== "web" || typeof document === "undefined") return () => undefined;
  const el = document.createElement("style");
  el.textContent = "html,body{overscroll-behavior:none}";
  document.head.appendChild(el);
  return () => el.remove();
}
