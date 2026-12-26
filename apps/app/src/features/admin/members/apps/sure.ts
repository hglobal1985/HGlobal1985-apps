/**
 * 鑰匙、暫停、停用、刪除登記：要先用指紋或臉部確認是本人（十分鐘內有效）。
 * 還沒確認就先整頁轉去會員中心，做完回到這一頁，再按一次剛才的按鈕。
 */
import { api, errorText, useApi } from "@kit/data";
import { goAway } from "@kit/session/old";
import { flashText, undoBar } from "@kit/ui";
import type { Saved } from "@shared/id-api.ts";
import { problemOf } from "../../../account/data.ts";
import { freshId, idGet } from "../data.ts";

export type MyKeys = { list: { id: string; name: string; at: string; lastAt: string | null }[]; confirmed: boolean };
export const useMyKeys = () => useApi<MyKeys>(idGet("keys/list", {}));

/** 整頁轉去確認。add＝多登記一個裝置。 */
export async function confirmMe(back: string, add = false): Promise<void> {
  try {
    goAway((await api<{ url: string }>("POST", "/id/keys/start", { back, ...(add ? { add: true } : {}) })).url);
  } catch (e) {
    flashText(errorText(e), "bad");
  }
}
/** 做一件要確認本人的事；還沒確認就先轉去確認，回 null。 */
export async function sureAct<T extends object = object>(back: string, path: string, body: object, say?: string): Promise<(T & Partial<Saved>) | null> {
  try {
    const r = await api<T & Partial<Saved>>("POST", `/id/${path}`, body);
    if (r.undo) undoBar(r.undo, freshId);
    else if (say) flashText(say);
    freshId();
    return r;
  } catch (e) {
    if (problemOf(e).code === "confirm_first") await confirmMe(back);
    else flashText(errorText(e), "bad");
    return null;
  }
}
