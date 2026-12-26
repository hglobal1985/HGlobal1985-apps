/** 換一列幾張（兩指打開、捏起來，電腦是 Ctrl＋滾輪）以後，剛才在看的那一張留在原本的位置，不會跳走。 */
import { type RefObject, useEffect, useRef } from "react";
import type { HostInstance } from "react-native";

export type Mark = { id: string; top: number };
type Box = RefObject<HostInstance | null>;
const el = (box: Box) => box.current as unknown as HTMLElement | null;
function scroller(node: HTMLElement): HTMLElement | null {
  let at = node.parentElement;
  while (at && !/(auto|scroll)/.test(getComputedStyle(at).overflowY)) at = at.parentElement;
  return at;
}
const find = (root: HTMLElement, id: string) => root.querySelector<HTMLElement>(`[data-file="${CSS.escape(id)}"]`);

/** 現在畫面正中間的是哪一張、離上面多遠。 */
export function markIn(box: Box): Mark | null {
  const root = el(box);
  if (!root) return null;
  const mid = window.innerHeight / 2;
  let best: Mark | null = null;
  let far = Infinity;
  for (const x of root.querySelectorAll<HTMLElement>("[data-file]")) {
    const r = x.getBoundingClientRect();
    const d = Math.abs((r.top + r.bottom) / 2 - mid);
    if (d < far) [best, far] = [{ id: x.dataset["file"]!, top: r.top }, d];
  }
  return best;
}
/** offset＝那一張在新的排法裡離縮圖格最上面多遠：先捲到那附近，畫出來以後再對準。 */
export function settle(box: Box, mark: Mark | null, offset: number): void {
  const root = el(box);
  const main = root && scroller(root);
  if (!root || !main || !mark) return;
  main.scrollTop += root.getBoundingClientRect().top + offset - mark.top;
  requestAnimationFrame(() => {
    const at = find(root, mark.id);
    if (at) main.scrollTop += at.getBoundingClientRect().top - mark.top;
  });
}
/** 電腦：按著 Ctrl 滾滾輪（觸控板兩指開合也是這個事件）。 */
export function useWheelZoom(box: Box, onStep: (by: 1 | -1) => void): void {
  const last = useRef(0);
  useEffect(() => {
    const root = el(box);
    if (!root) return;
    const on = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      if (e.timeStamp - last.current < 260) return;
      last.current = e.timeStamp;
      onStep(e.deltaY < 0 ? 1 : -1);
    };
    root.addEventListener("wheel", on, { passive: false });
    return () => root.removeEventListener("wheel", on);
  }, [box, onStep]);
}
