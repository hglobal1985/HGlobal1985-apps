import { Platform } from "react-native";
import { createScrollGuard } from "./scroll-click-core";

/**
 * 網頁：頁面剛捲動完（快速滑動停下來的那一瞬間）手指離開螢幕，常會被當成「點了一下」，
 * 把底下剛好停在手指下的列／卡片點開（杜杜龍 2026-12-05 回報：快速上滑到頂，報名名單、系列選單自己跳出來）。
 * 這裡在最外層攔截：最近 GUARD_MS（0.35 秒）內頁面有捲動，這一下點擊就忽略。全站同一份，不要在各畫面另寫。
 * 輸入框裡的文字自己捲動不算（杜杜龍 2026-12-22：打完網址按「匯入」第一下沒反應），判斷在 scroll-click-core.ts。
 */
if (Platform.OS === "web" && typeof window !== "undefined" && !(window as unknown as { __hgClickGuard?: boolean }).__hgClickGuard) {
  (window as unknown as { __hgClickGuard?: boolean }).__hgClickGuard = true;
  const guard = createScrollGuard();
  window.addEventListener("scroll", (e) => guard.scrolled(e.target, Date.now()), { capture: true, passive: true });
  window.addEventListener(
    "click",
    (e) => {
      if (guard.blocks(Date.now())) {
        e.stopPropagation();
        e.preventDefault();
      }
    },
    { capture: true },
  );
}
