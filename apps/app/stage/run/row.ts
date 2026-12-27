/**
 * 最上面那一排分類（杜杜龍 2026-12-27：「我要強制只可以一列」）：放不下就左右撥，字不縮小；選到的自己移到中間。
 * 橫著撥交給瀏覽器自己捲（樣式的 pan-x），影片不會動、也不會換分類；從這一排往下拉還是滑影片，和以前一樣。data-more＝放不下。
 */
import type { ReelTab } from "../../../../packages/shared/src/stage.ts";
import { tabsHtml } from "../view/stage.ts";
import { $, cls, html } from "./dom.ts";

export type Row = {
  /** 後台改了順序：重畫。一樣就不動。 */
  put(tabs: readonly ReelTab[], on: ReelTab): void;
  /** 亮哪一類；slow＝慢慢移過去。 */
  mark(t: ReelTab, slow: boolean): void;
  /** 現在這一類的下一類（1）、上一類（-1）。頭尾不繞圈。 */
  beside(d: -1 | 1): ReelTab | undefined;
};
export function row(root: HTMLElement): Row {
  const box = $(".tb", root)!;
  const each = () => [...box.querySelectorAll<HTMLElement>("[data-t]")];
  let on: HTMLElement | undefined;
  /** 兩邊還有沒有：有的那一邊淡出。 */
  const edge = () => {
    const left = box.scrollLeft;
    const more = box.scrollWidth - box.clientWidth;
    box.toggleAttribute("data-more", more > 1);
    cls(box, "l", left > 1);
    cls(box, "r", left < more - 1);
  };
  const center = (slow: boolean) => {
    if (on && box.scrollWidth > box.clientWidth) box.scrollTo({ left: on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2, behavior: slow ? "smooth" : "auto" });
    edge();
  };
  box.addEventListener("scroll", edge, { passive: true });
  // 電腦的滾輪：在這一排上面滾＝左右撥。
  box.addEventListener(
    "wheel",
    (e) => {
      if (e.ctrlKey || box.scrollWidth - box.clientWidth < 2) return;
      e.preventDefault();
      e.stopPropagation();
      box.scrollLeft += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (e.deltaMode ? 30 : 1);
    },
    { passive: false },
  );
  addEventListener("resize", () => center(false));
  const r: Row = {
    put(tabs, t) {
      if (each().map((b) => b.dataset.t).join() !== tabs.join()) html(box, tabsHtml(tabs, t));
      r.mark(t, true);
    },
    mark(t, slow) {
      for (const b of each()) {
        const mine = b.dataset.t === t;
        cls(b, "on", mine);
        if (mine) b.setAttribute("aria-current", "true"), (on = b);
        else b.removeAttribute("aria-current");
      }
      center(slow);
    },
    beside: (d) => (d > 0 ? on?.nextElementSibling : on?.previousElementSibling)?.getAttribute("data-t") as ReelTab | undefined,
  };
  return r;
}
