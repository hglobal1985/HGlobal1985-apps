/** 面板怎麼動（網頁版）：全部交給瀏覽器的動畫，手指拖的時候才由程式跟著。 */
import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import type { HostInstance } from "react-native";
import type { Follow, SheetMotion } from "./sheet-motion.ts";

const el = (r: { current: HostInstance | null }) => r.current as unknown as HTMLElement | null;

/** 彈上來要多久：和 kit.css 的 hg-sheet 一樣。 */
const RISE_MS = 420;
export function useSheetMotion(follow?: Follow): SheetMotion {
  const panel = useRef<HostInstance | null>(null);
  const dim = useRef<HostInstance | null>(null);
  const gone = useRef(false);
  const tell = useRef(follow);
  useLayoutEffect(() => {
    tell.current = follow;
  });
  useLayoutEffect(() => tell.current?.(1, RISE_MS), []);
  const move = useCallback((y: string, ease: string, fade: string) => {
    const p = el(panel);
    const d = el(dim);
    if (p) Object.assign(p.style, { animation: "none", transition: ease, transform: y });
    if (d) Object.assign(d.style, { animation: "none", transition: ease ? "opacity .2s" : "none", opacity: fade });
  }, []);
  return useMemo(
    () => ({
      panel: { ref: panel, dataSet: { in: "sheet" } },
      dim: { ref: dim, dataSet: { in: "fade" } },
      drag: (dy) => {
        const h = el(panel)?.offsetHeight ?? 1;
        // 往上拉只跟一點點，像拉橡皮筋。
        const k = Math.max(0, 1 - Math.max(0, dy) / h);
        move(`translateY(${dy > 0 ? dy : dy / 4}px)`, "", String(k));
        tell.current?.(k, 0);
      },
      rest: () => (move("translateY(0)", "transform .34s cubic-bezier(.2,1.1,.3,1)", "1"), tell.current?.(1, 340)),
      leave: (done) => {
        if (gone.current) return;
        gone.current = true;
        move("translateY(105%)", "transform .2s cubic-bezier(.4,0,1,1)", "0");
        tell.current?.(0, 200);
        setTimeout(done, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 200);
      },
      back: () => {
        gone.current = false;
        move("translateY(0)", "transform .34s cubic-bezier(.2,1.1,.3,1)", "1");
        tell.current?.(1, 340);
      },
    }),
    [move],
  );
}
