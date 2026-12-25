/** 用過某個功能（徽章、三件小事會算）：`did("share")`。只有登入的會員才送，同一次打開 App 同一件只送一次。 */
import { api } from "@kit/data";
import { sessionStore } from "@kit/session";

const sent = new Set<string>();
export function did(what: string): void {
  const s = sessionStore.get();
  if (!s.viewer || s.viewAs || sent.has(what)) return;
  sent.add(what);
  void api("POST", "/did", { what }).catch(() => sent.delete(what));
}
