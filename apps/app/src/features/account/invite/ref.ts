/**
 * 從誰的邀請進來的：記在這支手機，等他登入、填資料時帶過去。第一個邀請他的人為準，後來點別人的連結不會換掉。
 * 鍵名沿用舊網站的，舊的邀請還算數。值是邀請碼（公開代碼），或邀請卡編號。
 */
import { kv } from "@kit/store";
import { INVITE_CODE } from "@shared/invite.ts";

const KEY = "hg:invite:ref";
const CARD = /^[A-Za-z0-9_-]{8,60}$/;
const okRef = (x: unknown): x is string => typeof x === "string" && (INVITE_CODE.test(x) || CARD.test(x));

export const inviteRef = (): string | null => {
  const v = kv.get(KEY);
  return okRef(v) ? v : null;
};
/** 記下來；已經有就不動。回現在算誰的。 */
export function keepRef(ref: unknown): string | null {
  if (!okRef(ref)) return inviteRef();
  if (!inviteRef()) kv.set(KEY, ref);
  return inviteRef();
}
export const dropRef = (): void => kv.del(KEY);
