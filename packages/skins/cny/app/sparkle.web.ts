/** 每按一顆按鈕，手指那裡灑出幾片花瓣和金箔。只聽「真的按了」，捲動不算。 */
import { burst } from "../../../kit/src/skin/burst";
import { GOLD_BIT, PETAL } from "../bits.ts";

const BITS = [{ svg: PETAL, size: 12, color: "#E2455A" }, { svg: GOLD_BIT, size: 9 }, { svg: PETAL, size: 10, color: "#F08CA4" }];
export function sparkle(): () => void {
  const hit = (e: MouseEvent) => {
    // 用鍵盤按的沒有位置（0,0）；打字、拉進度條的不算。
    if ((!e.clientX && !e.clientY) || !(e.target as Element | null)?.closest?.("[data-press],a,button,[role=tab]")) return;
    burst({ at: { x: e.clientX, y: e.clientY }, bits: BITS, n: 7, reach: 46, fall: 26, ms: 620 });
  };
  addEventListener("click", hit, { capture: true, passive: true });
  return () => removeEventListener("click", hit, { capture: true });
}
