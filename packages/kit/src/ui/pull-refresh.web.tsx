/** 往下拉重新整理（網頁版）。要拉得夠多（畫面跟著走 110 點以上）放手才會更新，隨便滑一下不會觸發。 */
import { useEffect, useRef, useState, type RefObject } from "react";
import type { ScrollViewInstance } from "react-native";
import { feel } from "../feel/feel.ts";
import { useTheme } from "../theme/theme.tsx";
import { Spinner } from "./spinner";

const PULL = 280;
const GO = 0.8;

export function PullRefresh({ onRefresh, box }: { onRefresh: () => Promise<unknown>; box: RefObject<ScrollViewInstance | null> }) {
  const { c } = useTheme();
  const line = useRef<HTMLDivElement>(null);
  const run = useRef(onRefresh);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    run.current = onRefresh;
  }, [onRefresh]);
  useEffect(() => {
    const el = box.current as unknown as HTMLElement | null;
    const bar = line.current;
    if (!el || !bar || !matchMedia("(hover: none)").matches) return;
    let y0 = 0;
    let x0 = 0;
    let pulled = 0;
    let live = false;
    const paint = (px: number, ease = "") => Object.assign(bar.style, { height: `${px}px`, opacity: String(Math.min(1, px / 60)), transition: ease });
    const start = (e: TouchEvent) => {
      live = el.scrollTop <= 0 && e.touches.length === 1;
      y0 = e.touches[0]!.clientY;
      x0 = e.touches[0]!.clientX;
      pulled = 0;
    };
    const move = (e: TouchEvent) => {
      if (!live) return;
      const dy = e.touches[0]!.clientY - y0;
      if (dy < 0 || el.scrollTop > 0 || Math.abs(e.touches[0]!.clientX - x0) > dy) return void ((live = false), paint(0));
      if (dy < 24) return;
      pulled = dy;
      paint(Math.min(110, dy * 0.4));
      bar.dataset.ready = String(dy > PULL * GO);
    };
    const end = () => {
      if (!live) return;
      live = false;
      if (pulled < PULL * GO) return paint(0, "height .2s, opacity .2s");
      feel("open");
      setBusy(true);
      paint(56, "height .2s");
      void run
        .current()
        .catch(() => undefined)
        .finally(() => {
          setBusy(false);
          paint(0, "height .2s, opacity .2s");
        });
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: true });
    el.addEventListener("touchend", end, { passive: true });
    el.addEventListener("touchcancel", end, { passive: true });
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", end);
    };
  }, [box]);
  return (
    <div ref={line} aria-live="polite" style={{ height: 0, opacity: 0, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, color: c.textMuted, fontSize: 14, flex: "none" }}>
      {busy ? <Spinner size={22} color={c.accentText} /> : null}
      <span>{busy ? "更新中" : "往下拉，放手就更新"}</span>
    </div>
  );
}
