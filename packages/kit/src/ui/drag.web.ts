/**
 * 拖曳排序（網頁版）。左邊的把手一碰就能拖；手指長按整列也能拖。拖到畫面上下邊會自動捲。
 * 為了 200 多筆也順，拖的時候只動畫面上的位置（transform），不經過 React；放手、滑到定位以後才真的換順序，同一瞬間完成，不會閃。
 *
 * 用法：清單外層給 ref，每一列加 dataSet={{ slot: "l:教材" }}（能拖的）、"b:區塊"、"a:區塊的＋"（只當位置用），把手加 dataSet={{ grip: "" }}。
 */
import { useEffect, useRef, type RefObject } from "react";
import { flushSync } from "react-dom";
import { feel } from "../feel/feel.ts";
import type { DragBox, DragHow } from "./drag-types.ts";

/** 長按多久算要拖；手指在這段時間動超過 SLIP 就當成在捲動。 */
const HOLD_MS = 330;
const SLIP = 8;
/** 靠近上下邊多少點開始自動捲。 */
const EDGE = 96;
const MOVE = "transform .2s cubic-bezier(.2, 1, .3, 1)";

type Item = { el: HTMLElement; slot: string; top: number; h: number };
type Lift = {
  item: Item;
  /** 其他列，由上到下。 */
  rest: Item[];
  /** 拿起來那一列原本排第幾、佔多高（含和下一列的間隔）。 */
  from: number;
  room: number;
  /** 現在放手的話會排第幾。 */
  at: number;
  /** 手指離那一列上緣多遠。 */
  grab: number;
  y: number;
  scroller: HTMLElement;
  raf: number;
};

export function useDrag(box: RefObject<DragBox>, how: DragHow): void {
  const latest = useRef(how);
  useEffect(() => {
    latest.current = how;
  }, [how]);
  useEffect(() => {
    const root = box.current as unknown as HTMLElement | null;
    if (!root) return;
    let lift: Lift | null = null;
    let hold: { timer: ReturnType<typeof setTimeout>; x: number; y: number; id: number } | null = null;
    let settling = false;

    const viewTop = (s: HTMLElement) => s.getBoundingClientRect().top;
    /** 看得到的那張白卡（外層只負責位置）。 */
    const face = (row: HTMLElement) => (row.firstElementChild ?? row) as HTMLElement;
    const start = (row: HTMLElement, y: number, pointer: number) => {
      stopHold();
      if (lift || settling || !latest.current.can(row.dataset.slot!)) return;
      let scroller = root.parentElement;
      while (scroller && !(/(auto|scroll)/.test(getComputedStyle(scroller).overflowY) && scroller.scrollHeight > scroller.clientHeight)) scroller = scroller.parentElement;
      scroller ??= document.scrollingElement as HTMLElement;
      const zero = viewTop(scroller) - scroller.scrollTop;
      const all = Array.from(root.querySelectorAll<HTMLElement>("[data-slot]"), (el): Item => {
        const r = el.getBoundingClientRect();
        return { el, slot: el.dataset.slot!, top: r.top - zero, h: r.height };
      });
      const from = all.findIndex((x) => x.el === row);
      const item = all[from]!;
      const after = all[from + 1];
      const before = all[from - 1];
      const room = after ? after.top - item.top : before ? item.h + (item.top - before.top - before.h) : item.h;
      lift = { item, rest: all.filter((x) => x !== item), from, room, at: from, grab: y - zero - item.top, y, scroller, raf: 0 };
      try {
        root.setPointerCapture(pointer);
      } catch {
        /* 手指已經離開 */
      }
      feel("open");
      navigator.vibrate?.(12);
      document.documentElement.style.cursor = "grabbing";
      for (const x of lift.rest) x.el.style.transition = MOVE;
      // contentVisibility：平常離畫面很遠的列不畫，那個設定會把陰影切掉，拿起來時先關掉。
      Object.assign(row.style, { position: "relative", zIndex: "5", willChange: "transform", transition: "none", contentVisibility: "visible" });
      face(row).style.boxShadow = latest.current.lifted;
      tick();
    };
    /** 拿掉這一列之後，第 i 個位置的上緣。 */
    const topAt = (l: Lift, i: number): number => {
      const x = l.rest[i];
      if (x) return x.top - (i >= l.from ? l.room : 0);
      const last = l.rest[i - 1]!;
      return last.top - (i - 1 >= l.from ? l.room : 0) + last.h + (l.room - l.item.h);
    };
    const place = (l: Lift) => {
      const top = l.y - (viewTop(l.scroller) - l.scroller.scrollTop) - l.grab;
      l.item.el.style.transform = `translateY(${top - l.item.top}px) rotate(-1deg) scale(1.02)`;
      let at = l.at;
      while (at < l.rest.length && Math.abs(topAt(l, at + 1) - top) < Math.abs(topAt(l, at) - top)) at++;
      while (at > 0 && Math.abs(topAt(l, at - 1) - top) < Math.abs(topAt(l, at) - top)) at--;
      if (at === l.at) return;
      l.at = at;
      l.rest.forEach((x, i) => {
        const by = (i >= at ? l.room : 0) - (i >= l.from ? l.room : 0);
        const want = by ? `translateY(${by}px)` : "";
        if (x.el.style.transform !== want) x.el.style.transform = want;
      });
    };
    const tick = () => {
      if (!lift) return;
      const s = lift.scroller;
      const r = s.getBoundingClientRect();
      const [up, down] = [r.top + EDGE - lift.y, lift.y - (r.bottom - EDGE)];
      const speed = up > 0 ? -Math.min(1, up / EDGE) : down > 0 ? Math.min(1, down / EDGE) : 0;
      if (speed) s.scrollTop += speed * Math.abs(speed) * 22;
      place(lift);
      lift.raf = requestAnimationFrame(tick);
    };
    const end = (cancelled: boolean) => {
      stopHold();
      const l = lift;
      if (!l) return;
      lift = null;
      settling = true;
      cancelAnimationFrame(l.raf);
      document.documentElement.style.cursor = "";
      const moved = !cancelled && l.at !== l.from;
      const ok = moved && latest.current.fits(l.item.slot, l.rest[l.at]?.slot ?? null);
      // 放不下去的地方：全部滑回原位。
      if (!ok) for (const x of l.rest) x.el.style.transform = "";
      Object.assign(l.item.el.style, { transition: "transform .18s cubic-bezier(.2, 1, .3, 1)", transform: `translateY(${ok ? topAt(l, l.at) - l.item.top : 0}px)` });
      setTimeout(() => {
        // 換順序和拿掉位移在同一瞬間：先讓 React 排好，瀏覽器還沒畫之前就把位移清掉。
        for (const x of [l.item, ...l.rest]) x.el.style.transition = "none";
        if (ok) flushSync(() => latest.current.drop(l.item.slot, l.rest[l.at]?.slot ?? null));
        for (const x of [l.item, ...l.rest]) Object.assign(x.el.style, { transition: "", transform: "" });
        Object.assign(l.item.el.style, { position: "", zIndex: "", willChange: "", contentVisibility: "auto" });
        face(l.item.el).style.boxShadow = "";
        settling = false;
        if (moved && !ok) latest.current.refuse?.(l.item.slot, l.rest[l.at]?.slot ?? null);
      }, 190);
    };
    const stopHold = () => {
      if (hold) clearTimeout(hold.timer);
      hold = null;
    };

    const down = (e: PointerEvent) => {
      if (e.button !== 0 || lift) return;
      const el = e.target as HTMLElement;
      const row = el.closest<HTMLElement>("[data-slot]");
      if (!row || !root.contains(row)) return;
      if (el.closest("[data-grip]")) {
        e.preventDefault();
        return start(row, e.clientY, e.pointerId);
      }
      if (e.pointerType === "mouse" || !row.querySelector("[data-grip]")) return;
      stopHold();
      hold = { x: e.clientX, y: e.clientY, id: e.pointerId, timer: setTimeout(() => hold && start(row, hold.y, hold.id), HOLD_MS) };
    };
    const move = (e: PointerEvent) => {
      if (lift) lift.y = e.clientY;
      else if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > SLIP) stopHold();
    };
    const up = () => (lift ? end(false) : stopHold());
    const cancel = () => (lift ? end(true) : stopHold());
    // 拿起來之後不可以讓畫面跟著手指捲；放手後那一下也不可以算「點了這一列」。
    const still = (e: TouchEvent) => void (lift && e.cancelable && e.preventDefault());
    const noClick = (e: MouseEvent) => {
      if (!lift && !settling) return;
      e.preventDefault();
      e.stopPropagation();
    };
    const noMenu = (e: MouseEvent) => void ((lift || hold) && e.preventDefault());
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && lift) return end(true);
      const row = (e.target as HTMLElement).closest?.<HTMLElement>("[data-grip]")?.closest<HTMLElement>("[data-slot]");
      if (!row || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
      e.preventDefault();
      latest.current.step(row.dataset.slot!, e.key === "ArrowUp" ? -1 : 1);
    };
    root.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    root.addEventListener("touchmove", still, { passive: false });
    root.addEventListener("click", noClick, true);
    root.addEventListener("contextmenu", noMenu);
    root.addEventListener("keydown", key);
    return () => {
      stopHold();
      if (lift) cancelAnimationFrame(lift.raf);
      root.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      root.removeEventListener("touchmove", still);
      root.removeEventListener("click", noClick, true);
      root.removeEventListener("contextmenu", noMenu);
      root.removeEventListener("keydown", key);
    };
  }, [box]);
}
