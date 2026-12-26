/** 還沒讀的有幾則（分頁上的紅點、鈴鐺、主畫面圖示都看這一份）。即時送來新的數字就直接換，不用重問。 */
import { peek, put } from "@kit/data";
import type { NoticePulse } from "@shared/talk.ts";

export const PULSE = "/notices/pulse";
/** n＝通知、mine＝自己的聊天、box＝總部信箱。 */
export function setCounts(next: Partial<Pick<NoticePulse, "n" | "mine" | "box">>): void {
  const p = peek<NoticePulse>(PULSE);
  if (!p) return;
  const all = { ...p, ...next };
  put(PULSE, { ...all, chat: all.mine + all.box + Math.max(0, p.chat - p.mine - p.box) });
}
