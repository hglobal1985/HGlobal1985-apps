/**
 * 鎖死瀏覽器的上一頁／下一頁（杜杜龍 2026-12-02，只有網頁版）：
 * 瀏覽器的「上一頁、下一頁」與手機返回手勢都不會讓畫面離開或換頁；換頁一律靠 App 自己的按鈕（✕、返回…）。
 * 做法：App 自己用 router.back() 等造成的歷史移動（history.back／go／forward）會先蓋時間章放行；
 * 其他來源的 popstate（瀏覽器按鈕、手勢）就立刻用 history.go 退回原位。
 * 例外：上拉面板與全螢幕視窗自己處理的「上一頁」（sheetPopRecent）不攔，面板照常用上一頁關閉。
 */
import { Platform } from "react-native";
import { sheetPopRecent } from "@/lib/sheet-back";

export function installBrowserNavLock(): () => void {
  if (Platform.OS !== "web" || typeof window === "undefined") return () => undefined;
  const h = window.history;
  let allowUntil = 0;
  let undoing = false;
  const mark = () => {
    allowUntil = Date.now() + 600;
  };
  const back = h.back.bind(h);
  const go = h.go.bind(h);
  const fwd = h.forward.bind(h);
  h.back = () => {
    mark();
    back();
  };
  h.go = (d?: number) => {
    // 自己的「退回原位」不蓋章，其他呼叫（router.back 等）才放行
    if (!undoing) mark();
    go(d);
  };
  h.forward = () => {
    mark();
    fwd();
  };
  // 多墊一筆：讓第一頁按上一頁也是留在 App 內（而不是離開網站）
  try {
    h.pushState(h.state, "", window.location.href);
  } catch {
    /* 不能墊就算了 */
  }
  const onPop = () => {
    if (undoing) {
      undoing = false;
      return;
    }
    if (Date.now() < allowUntil || sheetPopRecent()) return;
    undoing = true;
    go(1);
    setTimeout(() => {
      undoing = false;
    }, 600);
  };
  window.addEventListener("popstate", onPop);
  return () => {
    window.removeEventListener("popstate", onPop);
    h.back = back;
    h.go = go;
    h.forward = fwd;
  };
}
