import { Platform } from "react-native";

/**
 * 捲到畫面上某個錨點（網頁）。網頁版上一頁還留在畫面底下（被藏起來）時也有同名錨點：挑目前看得到的那一個。
 */
export function scrollToVisible(id: string): void {
  if (Platform.OS !== "web" || typeof document === "undefined") return;
  const all = Array.from(document.querySelectorAll<HTMLElement>(`[id="${id}"]`));
  (all.find((el) => el.getClientRects().length) ?? all[0])?.scrollIntoView({ behavior: "smooth", block: "start" });
}
