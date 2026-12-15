import { Platform } from "react-native";

/**
 * 全站輸入框「不要自動填入」（杜杜龍 2026-12-15）：手機 Chrome 在鍵盤上方會跳出一列鑰匙（密碼）、卡片（信用卡）、定位（地址）的自動填入圖示，
 * 本站沒有要填密碼、信用卡、地址的欄位，所以所有輸入框一律標 autocomplete="off"，請瀏覽器不要自動填入、不要顯示那一列。
 * 最後顯示與否仍由瀏覽器決定（不保證 100% 消失）；會員也可在 Chrome 設定關掉自動填入。
 * 做法：新加進畫面的 input／textarea 立刻補上（MutationObserver），點進欄位時再補一次（保險）。
 * 個別欄位真的需要自動填入時，在元素加 data-autofill="keep" 就不會被改。
 */
const fix = (el: Element) => {
  if ((el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) && el.dataset.autofill !== "keep" && el.getAttribute("autocomplete") !== "off") el.setAttribute("autocomplete", "off");
};

export function installNoAutofill(): () => void {
  if (Platform.OS !== "web" || typeof document === "undefined" || typeof MutationObserver === "undefined") return () => undefined;
  document.querySelectorAll("input, textarea").forEach(fix);
  const obs = new MutationObserver((list) => {
    for (const m of list)
      for (const n of Array.from(m.addedNodes))
        if (n instanceof Element) {
          fix(n);
          n.querySelectorAll?.("input, textarea").forEach(fix);
        }
  });
  obs.observe(document.body, { childList: true, subtree: true });
  const onFocus = (e: FocusEvent) => e.target instanceof Element && fix(e.target);
  document.addEventListener("focusin", onFocus, true);
  return () => {
    obs.disconnect();
    document.removeEventListener("focusin", onFocus, true);
  };
}

/**
 * 每個 TextInput 一律展開這組（安卓、iOS、網頁都有效）：安卓 autoComplete off＋importantForAutofill no、iOS textContentType none（不跳密碼／信用卡／地址建議）、
 * 網頁 autoComplete 變成 autocomplete="off"。新增輸入框時也要寫 `<TextInput {...NO_AUTOFILL} …>`（杜杜龍 2026-12-15）。
 */
export const NO_AUTOFILL = { autoComplete: "off", importantForAutofill: "no", textContentType: "none" } as const;
