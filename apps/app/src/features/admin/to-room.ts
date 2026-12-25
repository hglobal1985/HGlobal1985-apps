/** 按房間。從「今天」走進去是往裡走；已經在別的房間就直接換，按上一頁會回到「今天」，不會一間一間倒著走。 */
import { go } from "@kit/layers";
import { panel } from "./slots.ts";

export function toRoom(path: string, here: string): void {
  panel.set(null);
  if (path === here) return;
  go(path, path === "/admin" ? "back" : here === "/admin" ? "push" : "replace");
}
/** 回會員看的那一邊：回到剛剛離開的那個分頁。 */
export const leaveAdmin = (tab: string | null): void => go(tab ?? "/home", "back");
