/** 他在不在這個分類、能不能移出（純函式，測試看 tests/chat-tools.test.ts）。 */
import type { ChatOwnTab } from "@shared/chat.ts";

export function tagLook(t: ChatOwnTab, own: readonly ChatOwnTab[], auto: readonly ChatOwnTab[]): { on: boolean; why?: string } {
  if (auto.includes(t)) return { on: true, why: "系統自動分類的，不能移出" };
  if (own.includes(t)) return { on: true };
  // 在其他分類裡的人都會列在好友，單獨拿掉好友沒有用。
  if (t === "friend" && own.length + auto.length) return { on: true, why: "在其他分類裡的人，都會列在好友" };
  return { on: false };
}
