/** 還沒讀的有幾則（主選單「聊天」、主畫面圖示都看這一份）。即時送來新的數字就直接換，不用重問。 */
import { peek, put, refresh } from "@kit/data";
import type { NoticePulse } from "@shared/talk.ts";
import type { Sec } from "./core.ts";

export const PULSE = "/notices/pulse";
/** n＝通知、mine＝自己的聊天、box＝總部信箱。 */
export function setCounts(next: Partial<Pick<NoticePulse, "n" | "mine" | "box">>): void {
  const p = peek<NoticePulse>(PULSE);
  if (!p) return;
  const all = { ...p, ...next };
  put(PULSE, { ...all, chat: all.mine + all.box + Math.max(0, p.chat - p.mine - p.box) });
}
let timer: ReturnType<typeof setTimeout> | undefined;
/** 加總由伺服器算的（中心的信箱、官方 LINE）：過一下再問一次。 */
export function recount(): void {
  clearTimeout(timer);
  timer = setTimeout(() => void refresh(PULSE), 800);
}
/** 用某個身分看的那一邊現在一共幾則還沒讀。中心可能管好幾個，再問一次。 */
export function setUnread(sec: Sec, n: number): void {
  if (!sec) return setCounts({ mine: n });
  if (sec === "sec") return setCounts({ box: n });
  recount();
}
