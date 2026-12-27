/** 隱藏對話、恢復顯示：按了就生效，五秒內可以復原。只影響自己，對方不會知道；他再傳訊息來就自己回到清單。 */
import { api, errorText, refresh } from "@kit/data";
import { flashText, undoBar } from "@kit/ui";
import type { ChatPeer } from "@shared/chat.ts";
import { homeChanged } from "./home-store.ts";

export const HIDDEN = "/chat/hidden";
const send = async (id: string, on: boolean): Promise<void> => {
  await api("POST", "/chat/hide", { id, on });
  homeChanged();
  void refresh(HIDDEN);
};
/** 回有沒有做成；undone＝按了復原以後畫面要跟著變的。 */
export async function hideChat(peer: Pick<ChatPeer, "id" | "name">, on: boolean, undone?: () => void): Promise<boolean> {
  try {
    await send(peer.id, on);
  } catch (e) {
    flashText(errorText(e), "bad");
    return false;
  }
  undoBar(on ? `已隱藏和${peer.name}的對話，他再傳來就會回到清單` : `已恢復顯示和${peer.name}的對話`, async () => {
    await send(peer.id, !on);
    undone?.();
  });
  return true;
}
