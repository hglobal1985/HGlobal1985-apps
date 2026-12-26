/**
 * 灑東西的動畫（網頁版）：噴開、從上面落下、飛過去。只用位移、旋轉、縮放、透明度，播完自己收掉，不擋手指。
 * 手機開了「減少動態效果」就不播。
 */
import { z } from "../theme/tokens.ts";
import type { Bit, Burst } from "./burst.ts";

const calm = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** 同時最多這麼多個：一直狂按也不會卡。 */
const MOST = 90;
let alive = 0;
let stage: HTMLElement | null = null;
function floor(): HTMLElement {
  if (stage?.isConnected) return stage;
  stage = document.createElement("div");
  stage.setAttribute("aria-hidden", "true");
  stage.style.cssText = `position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:${z.fx}`;
  document.body.append(stage);
  return stage;
}
function drop(svg: string, w: number, h: number, frames: Keyframe[], how: KeyframeAnimationOptions, color?: string): void {
  if (alive >= MOST) return;
  const el = document.createElement("div");
  el.style.cssText = `position:absolute;left:0;top:0;width:${w}px;height:${h}px;opacity:0;will-change:transform${color ? `;color:${color}` : ""}`;
  el.innerHTML = svg;
  floor().append(el);
  alive++;
  const end = () => {
    alive--;
    el.remove();
    if (!alive) stage = (stage?.remove(), null);
  };
  const a = el.animate(frames, how);
  a.onfinish = end;
  a.oncancel = end;
}
const any = (from: number, to: number): number => from + Math.random() * (to - from);
const pick = (bits: readonly Bit[], i: number): Bit => bits[i % bits.length]!;

export function burst({ at, bits, n = 12, reach = 110, fall = 130, ms = 1100 }: Burst): void {
  if (calm()) return;
  const { x, y } = at ?? { x: innerWidth / 2, y: innerHeight * 0.42 };
  for (let i = 0; i < n; i++) {
    const { svg, size, color } = pick(bits, i);
    const px = size * any(0.75, 1.25);
    const turn = (i / n) * Math.PI * 2 + any(-0.3, 0.3);
    const far = reach * any(0.55, 1);
    const [dx, dy] = [Math.cos(turn) * far, Math.sin(turn) * far - reach * 0.25];
    const spin = any(-200, 200);
    const to = (kx: number, ky: number, scale: number, k: number) => `translate3d(${x - px / 2 + dx * kx}px,${y - px / 2 + dy * kx + fall * ky}px,0) rotate(${spin * k}deg) scale(${scale})`;
    drop(svg, px, px, [{ transform: to(0, 0, 0.2, 0), opacity: 1 }, { transform: to(1, 0.05, 1, 0.5), opacity: 1, offset: 0.45, easing: "ease-in" }, { transform: to(1.15, 1, 0.75, 1), opacity: 0 }], { duration: ms * any(0.85, 1.15), easing: "cubic-bezier(.15,.85,.4,1)" }, color);
  }
}
export function rain({ bits, n = 30, ms = 2600 }: { bits: readonly Bit[]; n?: number; ms?: number }): void {
  if (calm()) return;
  for (let i = 0; i < n; i++) {
    const { svg, size, color } = pick(bits, i);
    const px = size * any(0.7, 1.3);
    const x = any(0, innerWidth - px);
    const [sway, spin] = [any(-60, 60), any(-300, 300)];
    drop(svg, px, px, [{ transform: `translate3d(${x}px,${-px * 2}px,0)`, opacity: 1 }, { opacity: 1, offset: 0.8 }, { transform: `translate3d(${x + sway}px,${innerHeight * 0.95}px,0) rotate(${spin}deg)`, opacity: 0 }], { duration: ms * any(0.7, 1.2), delay: any(0, ms * 0.5), easing: "cubic-bezier(.4,.1,.8,.9)", fill: "backwards" }, color);
  }
}
export function cross({ svg, w, h, top = 0.2, ms = 3400, delay = 0 }: { svg: string; w: number; h: number; top?: number; ms?: number; delay?: number }): void {
  if (calm()) return;
  const y = innerHeight * top;
  const at = (k: number, up: number, turn: number) => `translate3d(${-w + (innerWidth + w * 2) * k}px,${y - up}px,0) rotate(${turn}deg)`;
  drop(svg, w, h, [{ transform: at(0, -30, -8), opacity: 1 }, { transform: at(0.5, 26, 0), opacity: 1 }, { transform: at(1, -14, 6), opacity: 1 }], { duration: ms, delay, easing: "ease-in-out" });
}
