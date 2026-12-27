/**
 * iPad 從主畫面圖示打開時，網頁拿到的高度會比螢幕矮一條（大約是上面狀態列那麼高），那一條露出整頁最底層的顏色，
 * 變成主選單下面一條黑邊（杜杜龍 2026-12-27 的截圖）。網頁排不到那裡，只能把最底層塗成和主選單一樣的顏色，看起來就是連著的。
 * 只在從主畫面打開時塗：一般瀏覽器會拿這個顏色去染自己的工具列。
 */
import { fromHomeIcon } from "@kit/session/old";

export function paintUnder(color: string): void {
  if (fromHomeIcon()) document.documentElement.style.background = color;
}
