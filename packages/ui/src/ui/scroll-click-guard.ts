import { Platform } from "react-native";

/**
 * 網頁：頁面剛捲動完（快速滑動停下來的那一瞬間）手指離開螢幕，常會被當成「點了一下」，
 * 把底下剛好停在手指下的列／卡片點開（杜杜龍 2026-12-05 回報：快速上滑到頂，報名名單、系列選單自己跳出來）。
 * 這裡在最外層攔截：最近 GUARD_MS 內有捲動，這一下點擊就忽略。全站同一份，不要在各畫面另寫。
 */
const GUARD_MS = 350;
let lastScroll = 0;
if (Platform.OS === "web" && typeof window !== "undefined" && !(window as unknown as { __hgClickGuard?: boolean }).__hgClickGuard) {
  (window as unknown as { __hgClickGuard?: boolean }).__hgClickGuard = true;
  window.addEventListener("scroll", () => (lastScroll = Date.now()), { capture: true, passive: true });
  window.addEventListener(
    "click",
    (e) => {
      if (Date.now() - lastScroll < GUARD_MS) {
        e.stopPropagation();
        e.preventDefault();
      }
    },
    { capture: true },
  );
}
