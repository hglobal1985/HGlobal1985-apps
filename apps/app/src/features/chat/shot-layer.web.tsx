/**
 * 選截圖範圍時蓋在訊息上面的那一層（網頁版），和 LINE 一樣：選到的那一段是亮的、上下有虛線，其他變暗。
 * 放在捲動區裡面，跟著訊息一起捲；點到哪一則是看手指的位置，泡泡裡面的連結、照片都不會被按到。
 */
import { useLayoutEffect, useRef, useState } from "react";
import { chatMark } from "@kit/theme/tokens.ts";
import type { ShotLayerProps } from "./shot-layer.tsx";

/** 最下面那一則再多留一點，泡泡才不會貼著虛線。 */
const ROOM = 3;
const DIM = "rgba(0,0,0,0.32)";
const rowsIn = (el: Element | null): HTMLElement[] => [...(el?.parentElement?.querySelectorAll<HTMLElement>("[data-shot]") ?? [])];

export function ShotLayer({ ends, onTap }: ShotLayerProps) {
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState({ all: 0, top: 0, bottom: 0 });
  const [from, to] = ends ?? ["", ""];
  useLayoutEffect(() => {
    const el = box.current;
    const inner = el?.parentElement?.firstElementChild;
    if (!el || !inner) return;
    const measure = () => {
      const zero = inner.getBoundingClientRect().top;
      const rows = rowsIn(el);
      const [a, b] = [rows.find((r) => r.dataset.shot === from), rows.find((r) => r.dataset.shot === to)];
      const next = { all: (inner as HTMLElement).offsetHeight, top: a ? a.getBoundingClientRect().top - zero : 0, bottom: b ? b.getBoundingClientRect().bottom - zero + ROOM : 0 };
      setAt((was) => (was.all === next.all && was.top === next.top && was.bottom === next.bottom ? was : next));
    };
    measure();
    // 圖片載好、上面多載入舊的：位置跟著變。
    const ro = new ResizeObserver(measure);
    ro.observe(inner);
    return () => ro.disconnect();
  }, [from, to]);
  const tap = (y: number) => {
    let best: HTMLElement | undefined;
    let far = Infinity;
    for (const r of rowsIn(box.current)) {
      const { top, bottom } = r.getBoundingClientRect();
      const d = y < top ? top - y : y > bottom ? y - bottom : 0;
      if (d < far) [best, far] = [r, d];
    }
    if (best?.dataset.shot) onTap(best.dataset.shot);
  };
  const line = `1.5px dashed ${chatMark.logo}`;
  return (
    <div
      ref={box}
      role="presentation"
      onClick={(e) => tap(e.clientY)}
      onContextMenu={(e) => e.preventDefault()}
      style={{ position: "absolute", left: 0, right: 0, top: 0, height: at.all, zIndex: 1, cursor: "pointer", userSelect: "none", WebkitTouchCallout: "none", overflow: "hidden", ...(ends ? {} : { background: DIM }) }}
    >
      {ends ? (
        <>
          <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: at.top, background: DIM }} />
          <div data-shot-frame="" style={{ position: "absolute", left: 0, right: 0, top: at.top, height: at.bottom - at.top, boxSizing: "border-box", border: line }} />
          <div style={{ position: "absolute", left: 0, right: 0, top: at.bottom, bottom: 0, background: DIM }} />
        </>
      ) : null}
    </div>
  );
}
