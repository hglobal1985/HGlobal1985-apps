/** 每按一顆按鈕，手指那裡濺出幾片小雪花和星星。只聽「真的按了」，捲動不算。 */
import { STAR } from "../../../kit/src/skin/bits.ts";
import { burst } from "../../../kit/src/skin/burst";
import { FLAKE } from "../pics.ts";

const BITS = [{ svg: FLAKE, size: 13, color: "#7FB3D8" }, { svg: STAR, size: 11 }, { svg: FLAKE, size: 10, color: "#B9D7EA" }];
export function sparkle(): () => void {
  const hit = (e: MouseEvent) => {
    // 用鍵盤按的沒有位置（0,0）；打字、拉進度條的不算。
    if ((!e.clientX && !e.clientY) || !(e.target as Element | null)?.closest?.("[data-press],a,button,[role=tab]")) return;
    burst({ at: { x: e.clientX, y: e.clientY }, bits: BITS, n: 7, reach: 46, fall: 26, ms: 620 });
  };
  addEventListener("click", hit, { capture: true, passive: true });
  return () => removeEventListener("click", hit, { capture: true });
}
