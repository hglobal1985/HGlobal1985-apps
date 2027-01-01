import type { HostInstance } from "react-native";

/** 這一塊所在的那一頁（或面板）一個畫面放不放得下：找到外面那個會捲的，看裡面有沒有比它高。 */
export function overflows(el: HostInstance | null): boolean {
  let at = (el as unknown as HTMLElement | null)?.parentElement ?? null;
  while (at && !/auto|scroll/.test(getComputedStyle(at).overflowY)) at = at.parentElement;
  const box = at ?? document.scrollingElement;
  return !!box && box.scrollHeight > box.clientHeight + 8;
}
