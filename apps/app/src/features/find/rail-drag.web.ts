/** 手指（或滑鼠）按住左邊上下滑：標籤跟著手指、右邊馬上換。只點一下的不會走到這裡，照一般按鈕。 */
import { useEffect, useRef } from "react";
import { feel } from "@kit/feel";
import type { RailDrag } from "./rail-drag.ts";

const SLIP = 8;
const HOLD_MS = 260;

export function useRailDrag(box: { current: unknown }, on: RailDrag | null): void {
  const latest = useRef(on);
  useEffect(() => {
    latest.current = on;
  });
  const ready = !!on;
  const fits = on?.fits;
  useEffect(() => {
    const el = box.current as HTMLElement | null;
    if (!el || !ready) return;
    let from: { id: number; y: number; since: number; top: number } | null = null;
    let live = false;
    let last = -1;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const say = (y: number): void => {
      const o = latest.current;
      if (!o || !from) return;
      const at = Math.min(o.count - 1, Math.max(0, (y - from.top + el.scrollTop) / o.row - 0.5));
      if (Math.round(at) !== last) {
        if (last >= 0) feel("tap");
        last = Math.round(at);
      }
      o.onMove(at);
    };
    const start = (): void => {
      if (!from) return;
      live = true;
      last = -1;
      // 滑鼠滑出左邊也要跟著；手指本來就會一直跟著。
      el.setPointerCapture?.(from.id);
      if (!fits) el.style.overflowY = "hidden";
      say(from.y);
    };
    const down = (e: PointerEvent): void => {
      if (e.button || from) return;
      from = { id: e.pointerId, y: e.clientY, since: Date.now(), top: el.getBoundingClientRect().top };
      clearTimeout(timer);
      if (!fits && e.pointerType !== "mouse") timer = setTimeout(start, HOLD_MS);
    };
    const move = (e: PointerEvent): void => {
      if (!from || e.pointerId !== from.id) return;
      const far = Math.abs(e.clientY - from.y) > SLIP;
      if (!live && far) {
        // 左邊自己要捲的時候，一碰就滑是在捲，不是在換區。
        if (!fits && e.pointerType !== "mouse") return stop();
        start();
      }
      if (live) say(e.clientY);
    };
    const stop = (): void => {
      clearTimeout(timer);
      const [was, at] = [live, last];
      from = null;
      live = false;
      if (!was) return;
      if (!fits) el.style.overflowY = "";
      latest.current?.onEnd(Math.max(0, at));
      // 放開的那一下不可以又算「點了這一區」。
      const eat = (e: Event) => (e.preventDefault(), e.stopPropagation());
      el.addEventListener("click", eat, true);
      setTimeout(() => el.removeEventListener("click", eat, true), 60);
    };
    const end = (e: PointerEvent): void => void (from?.id === e.pointerId && stop());
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
    return () => {
      clearTimeout(timer);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", end);
      el.removeEventListener("pointercancel", end);
    };
  }, [box, ready, fits]);
}
export type { RailDrag } from "./rail-drag.ts";
