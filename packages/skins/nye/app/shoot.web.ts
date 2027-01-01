/** 在指定的位置放一朵煙火：往上衝、炸開、往下掉，播完自己收掉，不擋手指。手機開了「減少動態效果」就不播。 */
import { z } from "../../../kit/src/theme/tokens.ts";
import { BOOMS, ROCKET } from "../pics.ts";
import type { Shell } from "./shoot.ts";

/** 同時最多幾朵：一直狂按也不會卡。 */
const MOST = 14;
let alive = 0;
let next = 0;
const put = (svg: string, css: string): HTMLElement => {
  const el = document.createElement("div");
  el.setAttribute("aria-hidden", "true");
  el.style.cssText = `position:fixed;pointer-events:none;opacity:0;will-change:transform;z-index:${z.fx};${css}`;
  el.innerHTML = svg;
  document.body.append(el);
  return el;
};
export function shoot(list: readonly Shell[]): void {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const { x, y, size, late = 0, hue = next++ } of list) {
    if (alive >= MOST) return;
    alive++;
    const up = Math.min(150, Math.max(60, innerHeight - y));
    const line = put(ROCKET, `left:${x - 2}px;top:${y}px;width:4px;height:40px`);
    const ball = put(BOOMS[hue % BOOMS.length]!, `left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px;height:${size}px`);
    line.animate([{ transform: `translateY(${up}px)`, opacity: 1 }, { transform: "none", opacity: 1, offset: 0.9 }, { transform: "scaleY(.2)", opacity: 0 }], { duration: 300, delay: late, easing: "ease-out" }).onfinish = () => line.remove();
    const a = ball.animate([{ transform: "scale(.05)", opacity: 1, easing: "cubic-bezier(.08,.7,.25,1)" }, { transform: "scale(1)", opacity: 1, offset: 0.5 }, { transform: "translateY(18px) scale(1.1)", opacity: 0 }], { duration: 1500, delay: late + 270, easing: "ease-in" });
    const end = () => {
      alive--;
      ball.remove();
    };
    a.onfinish = end;
    a.oncancel = end;
  }
}
