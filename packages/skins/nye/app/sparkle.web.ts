/** 每按一顆按鈕，手指那裡濺出幾點星光。只聽「真的按了」，捲動不算。 */
import { burst } from "../../../kit/src/skin/burst";
import { SPARK } from "../pics.ts";

const BITS = ["#E0A21B", "#E2548A", "#2FA9CC", "#8467DB"].map((color, i) => ({ svg: SPARK, size: i % 2 ? 10 : 13, color }));
export function sparkle(): () => void {
  const hit = (e: MouseEvent) => {
    // 用鍵盤按的沒有位置（0,0）；打字、拉進度條的不算。
    if ((!e.clientX && !e.clientY) || !(e.target as Element | null)?.closest?.("[data-press],a,button,[role=tab]")) return;
    burst({ at: { x: e.clientX, y: e.clientY }, bits: BITS, n: 7, reach: 46, fall: 26, ms: 620 });
  };
  addEventListener("click", hit, { capture: true, passive: true });
  return () => removeEventListener("click", hit, { capture: true });
}
