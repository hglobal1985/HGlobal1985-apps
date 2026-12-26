/** 後台「人」的頁共用：讀會員中心、做一件事（可以復原）、把讀過的換新。路徑和回答的樣子在 apps/id/README.md。 */
import { api, errorText, refresh } from "@kit/data";
import { flashText, undoBar } from "@kit/ui";
import type { Saved } from "@shared/id-api.ts";
import { idGet } from "../../account/data.ts";

export { idGet };
/** 一頁一頁往下拿的清單，給 useMore 用。 */
export const idMore = (path: string, body: object = {}): string => `/id/${path}?more=1&b=${encodeURIComponent(JSON.stringify(body))}`;

/** 人的資料變了：會員中心讀過的、「今天」、名片都換新的。 */
export const freshId = (): void => void refresh("/id/", "/today", "/members");
/** 做一件事。做好了跳「復原」（或一句話）；不行就說原因，回 null。 */
export async function act<T extends object = object>(path: string, body: object, say?: string): Promise<(T & Saved) | null> {
  try {
    const r = await api<T & Saved>("POST", `/id/${path}`, body);
    if (r.undo) undoBar(r.undo, freshId);
    else if (say) flashText(say);
    freshId();
    return r;
  } catch (e) {
    flashText(errorText(e), "bad");
    return null;
  }
}
