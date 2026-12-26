/** 即時連線（手機 App 版）：還沒接，聊天改成定時去問。網頁版見 live.web.ts。 */
import { createStore } from "@kit/store";
import type { ChatPacket } from "@shared/chat.ts";

export type LiveOf = {
  /** 收到一包新的事。 */
  take: (p: ChatPacket) => void;
  /** 接上了（第一次、斷掉又接回來都會叫）。 */
  up: (v: string) => void;
  /** 伺服器說已經登出了。 */
  out: () => void;
};
/** 現在有沒有接上。 */
export const linked = createStore(false);
export const startLive = (_: LiveOf): (() => void) => () => undefined;
/** 告訴伺服器正在看哪一間（正在看的不用響手機）；0＝沒有在看。 */
export const look = (_conv: number): void => undefined;
/** 人是不是真的在看：App 在最前面。 */
export const watching = (): boolean => true;
export const onWatching = (_fn: () => void): (() => void) => () => undefined;
