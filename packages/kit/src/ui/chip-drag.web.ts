/**
 * 膠囊標籤長按拖曳（網頁版）：標籤會換行，所以左右上下都能拖，放開時離哪一個最近就排到那裡。
 * 標籤自己的外層要有 dataSet={{ chip: "" }}。外面的整列也能長按拖（sort-list），所以按在標籤上時不讓它知道。
 */
import { type RefObject, useEffect, useRef } from "react";
import { feel } from "../feel/feel.ts";
import type { DragBox } from "./drag-types.ts";

const HOLD_MS = 330;
const SLIP = 8;
export const canDragChips = true;
export function useChipDrag(box: RefObject<DragBox>, drop: (from: number, to: number) => void, off: boolean): void {
  const latest = useRef(drop);
  useEffect(() => {
    latest.current = drop;
  }, [drop]);
  useEffect(() => {
    const root = box.current as unknown as HTMLElement | null;
    if (!root || off) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let at: { x: number; y: number } | null = null;
    let lift: { el: HTMLElement; from: number; to: number; all: { el: HTMLElement; x: number; y: number }[] } | null = null;
    let justDropped = false;
    const chips = () => Array.from(root.querySelectorAll<HTMLElement>("[data-chip]"));
    const down = (e: PointerEvent) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>("[data-chip]");
      if (!el || (e.pointerType === "mouse" && e.button !== 0)) return;
      e.stopPropagation();
      at = { x: e.clientX, y: e.clientY };
      clearTimeout(timer);
      timer = setTimeout(() => {
        const list = chips();
        const from = list.indexOf(el);
        if (from < 0 || list.length < 2) return;
        lift = { el, from, to: from, all: list.map((x) => ((r) => ({ el: x, x: r.left + r.width / 2, y: r.top + r.height / 2 }))(x.getBoundingClientRect())) };
        try {
          root.setPointerCapture(e.pointerId);
        } catch {
          /* 手指已經離開 */
        }
        feel("open");
        navigator.vibrate?.(12);
        Object.assign(el.style, { position: "relative", zIndex: "5", transition: "none", opacity: "0.92" });
      }, HOLD_MS);
    };
    const move = (e: PointerEvent) => {
      if (!at) return;
      const [dx, dy] = [e.clientX - at.x, e.clientY - at.y];
      if (!lift) return void (Math.hypot(dx, dy) > SLIP && stop());
      lift.el.style.transform = `translate(${dx}px, ${dy}px) scale(1.06)`;
      const me = lift.all[lift.from]!;
      // 上下離一排以上才算換排，左右小小的晃動不會跳到別排。
      const far = (x: { x: number; y: number }) => Math.hypot(me.x + dx - x.x, (me.y + dy - x.y) * 2);
      const to = lift.all.reduce((best, x, i) => (far(x) < far(lift!.all[best]!) ? i : best), lift.from);
      if (to === lift.to) return;
      lift.to = to;
      lift.all.forEach((x, i) => (x.el.style.outline = i === to && i !== lift!.from ? "2px dashed currentColor" : ""));
    };
    const stop = () => {
      clearTimeout(timer);
      at = null;
      if (!lift) return;
      const { el, from, to, all } = lift;
      lift = null;
      for (const x of all) x.el.style.outline = "";
      Object.assign(el.style, { position: "", zIndex: "", transition: "", opacity: "", transform: "" });
      justDropped = true;
      setTimeout(() => (justDropped = false), 60);
      if (to !== from) latest.current(from, to);
    };
    const cancel = () => {
      if (lift) lift.to = lift.from;
      stop();
    };
    // 拿起來以後畫面不要跟著捲；放開那一下不要當成按了叉叉。
    const still = (e: TouchEvent) => void (lift && e.preventDefault());
    const click = (e: MouseEvent) => void (justDropped && (e.stopPropagation(), e.preventDefault()));
    const menu = (e: Event) => void (at && e.preventDefault());
    root.addEventListener("pointerdown", down);
    root.addEventListener("pointermove", move);
    root.addEventListener("pointerup", stop);
    root.addEventListener("pointercancel", cancel);
    root.addEventListener("touchmove", still, { passive: false });
    root.addEventListener("click", click, true);
    root.addEventListener("contextmenu", menu);
    return () => {
      cancel();
      root.removeEventListener("pointerdown", down);
      root.removeEventListener("pointermove", move);
      root.removeEventListener("pointerup", stop);
      root.removeEventListener("pointercancel", cancel);
      root.removeEventListener("touchmove", still);
      root.removeEventListener("click", click, true);
      root.removeEventListener("contextmenu", menu);
    };
  }, [box, off]);
}
