/**
 * 清單的一列可以左右滑，工具列直接出現在那一列上（網頁版）。說明看 slide-row.tsx。
 * 跟著手指走的時候只改 transform、不重畫；放手以後交給瀏覽器的動畫（減少動態的人不播，kit.css 統一管）。
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { useTheme } from "../theme/theme.tsx";
import { feel } from "../feel/feel.ts";
import { IconButton } from "./icon-button.tsx";
import { EDGE, goesOn, isSlide, slideFit, type SlideRowProps } from "./slide-row-types.ts";
import { SlideCell } from "./slide-tools.tsx";

export type { SlideAct, SlideRowProps } from "./slide-row-types.ts";
const MS = 200;
/** 全站一次只開一列。 */
let shown: { shut: () => void } | null = null;
/** 吃掉接下來那一下點擊：滑完放手、點別處收起來，都不可以順便點進某一列。 */
function eatClick(within: Element | null): void {
  const eat = (e: Event) => {
    const t = e.target as Element;
    if (within && (!within.contains(t) || t.closest("[data-dots]"))) return;
    e.preventDefault();
    e.stopPropagation();
  };
  window.addEventListener("click", eat, { capture: true, once: true });
  setTimeout(() => window.removeEventListener("click", eat, true), 500);
}

type View = { /** 1＝從右邊出來、-1＝從左邊出來。 */ side: 1 | -1; left: number; cell: number };
export function SlideRow({ name, count, keep = 0, tools, children }: SlideRowProps) {
  const { c } = useTheme();
  const box = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View | null>(null);
  const live = useRef({ view: null as View | null, focus: false, gone: undefined as ReturnType<typeof setTimeout> | undefined });
  /** 手指現在的樣子。was＝碰到的時候工具列是不是已經開著。 */
  const drag = useRef<{ id: number; x: number; y: number; at: number; dx: number; on: boolean; was: boolean } | null>(null);
  const me = useRef({ shut: () => undefined as void });

  const put = (x: string, ms: number) => {
    if (panel.current) Object.assign(panel.current.style, { transition: ms ? `transform ${ms}ms cubic-bezier(.2,.9,.3,1)` : "none", transform: `translateX(${x})` });
  };
  /** 照手指的位置擺。 */
  const follow = useCallback(() => {
    const [d, v, w] = [drag.current, live.current.view, panel.current?.offsetWidth ?? 0];
    if (!d || !v) return;
    put(`${d.was ? d.dx : v.side > 0 ? Math.min(w, Math.max(0, w + d.dx)) : Math.max(-w, Math.min(0, d.dx - w))}px`, 0);
  }, []);
  const show = (side: 1 | -1) => {
    clearTimeout(live.current.gone);
    if (shown && shown !== me.current) shown.shut();
    shown = me.current;
    const v = { side, ...slideFit(box.current?.offsetWidth ?? 0, keep, count) };
    live.current.view = v;
    setView(v);
  };
  const shut = useCallback((way?: 1 | -1) => {
    const v = live.current.view;
    if (!v) return;
    live.current.view = null;
    drag.current = null;
    if (shown === me.current) shown = null;
    if (panel.current?.contains(document.activeElement)) box.current?.querySelector<HTMLElement>("[data-dots] [role=button]")?.focus({ preventScroll: true });
    put(`${(way ?? v.side) * 100}%`, MS);
    live.current.gone = setTimeout(() => setView(null), MS);
  }, []);
  useEffect(() => {
    const mine = me.current;
    mine.shut = () => shut();
    const l = live.current;
    return () => {
      clearTimeout(l.gone);
      if (shown === mine) shown = null;
    };
  }, [shut]);
  /** 長按、按右鍵、按「⋯」：自己滑出來。 */
  const open = (focus = false) => {
    if (live.current.view) return;
    live.current.focus = focus;
    show(1);
  };
  useLayoutEffect(() => {
    if (!view || !live.current.view) return;
    if (drag.current?.on) return follow();
    put(`${view.side * 100}%`, 0);
    void panel.current?.offsetWidth;
    put("0", MS);
    if (live.current.focus) panel.current?.querySelector<HTMLElement>("[role=button]")?.focus({ preventScroll: true });
  }, [view, follow]);
  // 點別處、捲動、把焦點移走、按 Esc：收起來。
  useEffect(() => {
    if (!view) return;
    const inside = (e: Event) => !!panel.current?.contains(e.target as Node);
    const down = (e: Event) => {
      if (inside(e) || !live.current.view) return;
      shut();
      eatClick(box.current?.closest("[data-scroll]") ?? box.current);
    };
    const scroll = (e: Event) => (e.target as Node).contains(box.current) && shut();
    const focus = (e: Event) => inside(e) || shut();
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !live.current.view) return;
      e.stopPropagation();
      shut();
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("scroll", scroll, true);
    window.addEventListener("focusin", focus, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("scroll", scroll, true);
      window.removeEventListener("focusin", focus, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [view, shut]);

  const end = (e: PointerEvent, ok: boolean) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (!d.on) return;
    if (ok) eatClick(box.current);
    const v = live.current.view;
    if (!v) return;
    const yes = ok && goesOn(d.dx, performance.now() - d.at);
    if (d.was) return yes ? shut(d.dx > 0 ? 1 : -1) : put("0", MS);
    if (!yes || Math.sign(d.dx) !== -v.side) return shut();
    feel("tap");
    put("0", MS);
  };
  return (
    <div
      ref={box}
      data-slide=""
      style={{ position: "relative", overflow: "hidden", touchAction: "pan-y" }}
      onContextMenu={(e: MouseEvent) => {
        e.preventDefault();
        open();
      }}
      onPointerDown={(e) => {
        // 滑鼠不用拖的（會和選字、拖連結打架），按右鍵或「⋯」。
        if (e.pointerType === "mouse" || !e.isPrimary || e.clientX < EDGE) return;
        drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, at: performance.now(), dx: 0, on: false, was: !!live.current.view };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        const dx = e.clientX - d.x;
        if (!d.on) {
          const is = isSlide(dx, e.clientY - d.y);
          if (is === null) return;
          // 長按剛打開、手指還沒放：不跟著動。
          if (!is || (!d.was && live.current.view)) return void (drag.current = null);
          d.on = true;
          // 從現在的位置開始算，不會一下子跳過去。
          d.x = e.clientX;
          box.current?.setPointerCapture(e.pointerId);
          if (!d.was) show(dx < 0 ? 1 : -1);
          return;
        }
        d.dx = dx;
        follow();
      }}
      onPointerUp={(e) => end(e, true)}
      onPointerCancel={(e) => end(e, false)}
    >
      {children(() => open())}
      <div data-dots="" onClick={(e) => e.stopPropagation()} style={{ background: c.surface }}>
        <IconButton icon="ellipsis-horizontal" label={`${name}的工具`} onPress={() => open(true)} />
      </div>
      {view ? (
        <div style={{ position: "absolute", left: view.left, right: 0, top: 0, bottom: 1, overflow: "hidden", pointerEvents: "none" }}>
          <div ref={panel} role="toolbar" aria-label={`${name}的工具`} style={{ position: "absolute", inset: 0, display: "flex", pointerEvents: "auto", willChange: "transform", transform: `translateX(${view.side * 100}%)` }}>
            <SlideCell value={view.cell}>{tools(shut)}</SlideCell>
          </div>
        </div>
      ) : null}
    </div>
  );
}
