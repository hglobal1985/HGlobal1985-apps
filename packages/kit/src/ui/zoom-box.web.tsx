/** 兩指放大、點兩下放大、拖著看、左右滑換張、往下甩關掉、按住不動打開功能表（網頁版）。直接改樣式，不經過 React，手指跟得上。 */
import { useEffect, useRef } from "react";
import type { ZoomBoxProps } from "./zoom-box.tsx";

const MAX = 5;
/** 按住多久算長按。 */
const HOLD = 450;
export function ZoomBox({ children, onSwipe, onDown, onTap, onHold, enter = 0 }: ZoomBoxProps) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const act = useRef({ onSwipe, onDown, onTap, onHold });
  useEffect(() => {
    act.current = { onSwipe, onDown, onTap, onHold };
  }, [onSwipe, onDown, onTap, onHold]);
  useEffect(() => {
    if (enter && !matchMedia("(prefers-reduced-motion: reduce)").matches) inner.current?.animate([{ transform: `translateX(${enter * 22}%)`, opacity: 0.2 }, { transform: "none", opacity: 1 }], { duration: 190, easing: "cubic-bezier(.2,.9,.3,1)" });
  }, [enter]);
  useEffect(() => {
    const box = outer.current;
    const pic = inner.current;
    if (!box || !pic) return;
    let [k, x, y] = [1, 0, 0];
    const fingers = new Map<number, { x: number; y: number }>();
    let from = { k: 1, x: 0, y: 0, gap: 0, cx: 0, cy: 0, at: 0 };
    let tapAt = 0;
    let single = 0;
    let press = 0;
    /** 這一次已經算長按了：放開手不再當成點一下。 */
    let held = false;
    const paint = (ease = "") => Object.assign(pic.style, { transition: ease, transform: `translate(${x}px,${y}px) scale(${k})` });
    const hold = () => {
      const [mx, my] = [(box.clientWidth * (k - 1)) / 2, (box.clientHeight * (k - 1)) / 2];
      x = Math.min(mx, Math.max(-mx, x));
      y = Math.min(my, Math.max(-my, y));
    };
    const mark = () => {
      const p = [...fingers.values()];
      const [a, b] = [p[0]!, p[1] ?? p[0]!];
      from = { k, x, y, gap: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, at: performance.now() };
    };
    const zoomAt = (to: number, px: number, py: number) => {
      const r = box.getBoundingClientRect();
      const [ox, oy] = [px - r.left - r.width / 2, py - r.top - r.height / 2];
      const n = Math.min(MAX, Math.max(1, to));
      x = ox - ((ox - x) * n) / k;
      y = oy - ((oy - y) * n) / k;
      k = n;
      hold();
    };
    const down = (e: PointerEvent) => {
      box.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      mark();
      clearTimeout(press);
      held = false;
      if (fingers.size === 1 && e.button === 0) press = window.setTimeout(() => ((held = true), act.current.onHold?.()), HOLD);
    };
    const move = (e: PointerEvent) => {
      if (!fingers.has(e.pointerId)) return;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (held) return;
      const p = [...fingers.values()];
      // 手指稍微晃一下還算按住；真的移動、放第二隻手指就不是長按。
      if (p.length > 1 || Math.hypot(e.clientX - from.cx, e.clientY - from.cy) > 8) clearTimeout(press);
      if (p.length >= 2) {
        const [a, b] = [p[0]!, p[1]!];
        [k, x, y] = [from.k, from.x, from.y];
        zoomAt((from.k * Math.hypot(a.x - b.x, a.y - b.y)) / (from.gap || 1), from.cx, from.cy);
        x += (a.x + b.x) / 2 - from.cx;
        y += (a.y + b.y) / 2 - from.cy;
      } else {
        x = from.x + e.clientX - from.cx;
        y = from.y + e.clientY - from.cy;
      }
      if (k > 1) hold();
      paint();
    };
    const up = (e: PointerEvent) => {
      clearTimeout(press);
      if (!fingers.delete(e.pointerId)) return;
      if (held) {
        if (k === 1) x = y = 0;
        return void paint();
      }
      if (fingers.size) return mark();
      const [dx, dy, ms] = [e.clientX - from.cx, e.clientY - from.cy, performance.now() - from.at];
      if (Math.hypot(dx, dy) < 8 && ms < 300) {
        clearTimeout(single);
        const twice = performance.now() - tapAt < 320;
        if (twice) zoomAt(k > 1 ? 1 : 2.5, e.clientX, e.clientY);
        else single = window.setTimeout(() => act.current.onTap?.(), 330);
        tapAt = twice ? 0 : performance.now();
      } else if (k === 1) {
        if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 60) return act.current.onSwipe?.(dx > 0 ? -1 : 1), void ((x = y = 0), paint("transform .2s"));
        if (dy > 110) return act.current.onDown?.();
      }
      if (k === 1) x = y = 0;
      hold();
      paint("transform .2s cubic-bezier(.2,.9,.3,1)");
    };
    const menu = (e: MouseEvent) => {
      if (!act.current.onHold) return;
      e.preventDefault();
      if ((e as PointerEvent).pointerType === "mouse") act.current.onHold();
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomAt(k * Math.exp(-e.deltaY / 300), e.clientX, e.clientY);
      paint();
    };
    const key = (e: KeyboardEvent) => (e.key === "ArrowLeft" ? act.current.onSwipe?.(-1) : e.key === "ArrowRight" ? act.current.onSwipe?.(1) : undefined);
    box.addEventListener("pointerdown", down);
    box.addEventListener("pointermove", move);
    box.addEventListener("pointerup", up);
    box.addEventListener("pointercancel", up);
    box.addEventListener("contextmenu", menu);
    box.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("keydown", key);
    return () => {
      clearTimeout(single);
      clearTimeout(press);
      box.removeEventListener("contextmenu", menu);
      box.removeEventListener("pointerdown", down);
      box.removeEventListener("pointermove", move);
      box.removeEventListener("pointerup", up);
      box.removeEventListener("pointercancel", up);
      box.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", key);
    };
  }, []);
  return (
    <div ref={outer} style={{ flex: 1, position: "relative", overflow: "hidden", touchAction: "none", cursor: "zoom-in" }}>
      <div ref={inner} style={{ position: "absolute", inset: 0, willChange: "transform" }}>
        {children}
      </div>
    </div>
  );
}
