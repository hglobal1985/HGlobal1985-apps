/**
 * 按住偷看時手指滑到哪（網頁版）。用觸控事件、不用指標事件：瀏覽器決定要捲動時會收走指標，觸控事件還是一直都有。
 * 捲動由 glide 的 lock 關掉，所以這裡不用攔手指，平常捲動完全不受影響。
 */
import type { Finger } from "./finger.ts";

const SLIP = 12;
export function followFinger(on: Finger): () => void {
  let from: { x: number; y: number } | null = null;
  let moved = false;
  const spot = (e: TouchEvent) => e.changedTouches[0]!;
  const move = (e: TouchEvent): void => {
    const { clientX: x, clientY: y } = spot(e);
    from ??= { x, y };
    if (Math.hypot(x - from.x, y - from.y) > SLIP) moved = true;
    if (moved) on.move(x, y);
  };
  const up = (e: TouchEvent): void => on.up(spot(e).clientX, spot(e).clientY, moved);
  const how = { capture: true, passive: true } as const;
  window.addEventListener("touchmove", move, how);
  window.addEventListener("touchend", up, how);
  window.addEventListener("touchcancel", on.cancel, how);
  return () => {
    window.removeEventListener("touchmove", move, how);
    window.removeEventListener("touchend", up, how);
    window.removeEventListener("touchcancel", on.cancel, how);
  };
}
export type { Finger } from "./finger.ts";
