/** 清單已經在最上面還往下拉：拉的是整個面板（網頁版）。 */
import { type RefObject, useEffect, useRef } from "react";
import type { PullShut } from "./pull-shut.ts";

export function usePullShut(box: RefObject<unknown>, on: boolean, how: PullShut): void {
  const latest = useRef(how);
  useEffect(() => {
    latest.current = how;
  }, [how]);
  useEffect(() => {
    const el = box.current as HTMLElement | null;
    if (!el || !on) return;
    let mode: "" | "maybe" | "pull" = "";
    let [x0, y0, y1, t1, speed] = [0, 0, 0, 0, 0];
    const start = (e: TouchEvent) => {
      const f = e.touches[0]!;
      mode = e.touches.length === 1 && el.scrollTop <= 0 ? "maybe" : "";
      [x0, y0, y1, t1, speed] = [f.clientX, f.clientY, f.clientY, e.timeStamp, 0];
    };
    const move = (e: TouchEvent) => {
      if (!mode) return;
      const { clientX: x, clientY: y } = e.touches[0]!;
      if (mode === "maybe") {
        if (y < y0 || Math.abs(x - x0) > y - y0) return void (mode = "");
        if (y > y0) mode = "pull";
      }
      // 這一下不可以又讓瀏覽器拿去捲。
      if (e.cancelable) e.preventDefault();
      if (e.timeStamp > t1) speed = (y - y1) / (e.timeStamp - t1);
      [y1, t1] = [y, e.timeStamp];
      latest.current.drag(Math.max(0, y - y0));
    };
    const end = () => {
      if (mode === "pull") latest.current.end(Math.max(0, y1 - y0), speed);
      mode = "";
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", end);
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", end);
    };
  }, [box, on]);
}
