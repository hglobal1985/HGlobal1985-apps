import { useEffect } from "react";
import { Platform } from "react-native";

/** 聊天訊息區與長按選單的編號（nativeID）：這兩塊在網頁上不讓瀏覽器自己反白文字、跳出「複製／全選／網頁搜尋」或圖片的系統選單。 */
export const CHAT_MSGS_ID = "chat-msgs";
export const CHAT_MENU_ID = "chat-msg-menu";
const CSS = `#${CHAT_MSGS_ID},#${CHAT_MSGS_ID} *,#${CHAT_MENU_ID},#${CHAT_MENU_ID} *{-webkit-user-select:none!important;user-select:none!important;-webkit-touch-callout:none!important}#${CHAT_MSGS_ID} img{-webkit-user-drag:none;pointer-events:auto}`;

/**
 * 長按訊息只跳出行動大學自己的選單（杜杜龍 2026-12-18 回報長按會跳出瀏覽器的複製文字選單）：
 * 網頁上把訊息區設成不能反白、不出系統長按選單，並擋掉右鍵／長按的 contextmenu。要複製文字請用自己選單的「複製」。
 */
export function useNoBrowserLongPress() {
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const tag = document.createElement("style");
    tag.textContent = CSS;
    document.head.appendChild(tag);
    const block = (e: Event) => {
      const t = e.target as Element | null;
      if (t?.closest?.(`#${CHAT_MSGS_ID},#${CHAT_MENU_ID}`)) e.preventDefault();
    };
    document.addEventListener("contextmenu", block);
    document.addEventListener("selectstart", block);
    return () => {
      tag.remove();
      document.removeEventListener("contextmenu", block);
      document.removeEventListener("selectstart", block);
    };
  }, []);
}
