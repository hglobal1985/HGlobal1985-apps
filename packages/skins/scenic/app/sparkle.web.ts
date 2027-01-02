/** 每按一顆按鈕，手指那裡濺出幾個小東西。只聽「真的按了」，捲動不算。 */
import { burst } from "../../../kit/src/skin/burst";

export function sparkle(bits: readonly string[]): () => void {
  const list = bits.map((svg, i) => ({ svg, size: i % 2 ? 11 : 14 }));
  const hit = (e: MouseEvent) => {
    // 用鍵盤按的沒有位置（0,0）；打字、拉進度條的不算。
    if ((!e.clientX && !e.clientY) || !(e.target as Element | null)?.closest?.("[data-press],a,button,[role=tab]")) return;
    burst({ at: { x: e.clientX, y: e.clientY }, bits: list, n: 7, reach: 46, fall: 30, ms: 680 });
  };
  addEventListener("click", hit, { capture: true, passive: true });
  return () => removeEventListener("click", hit, { capture: true });
}
