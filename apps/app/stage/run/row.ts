/**
 * 最上面那一排分類（杜杜龍 2026-12-27：「我要強制只可以一列」）：放不下就左右撥，字不縮小；選到的放大兩倍、自己移到中間。
 * 放大縮小是「畫」出來的（transform），版面一次就排到定位：左右滑影片時每一下只改這一排十個字的 transform，不重排、不碰播放器。
 * 橫著撥交給瀏覽器自己捲（樣式的 pan-x），影片不會動、也不會換分類；從這一排往下拉還是滑影片，和以前一樣。data-more＝放不下。
 */
import type { ReelTab } from "../../../../packages/shared/src/stage.ts";
import { tabsHtml } from "../view/stage.ts";
import { $, cls, html } from "./dom.ts";
import { calm as still } from "./env.ts";

/** 選到的那一類，字是別人的幾倍（和 view/css.ts 的 .tb .on 一樣）。 */
const BIG = 2;
/** 按一下換過去要多久；曲線和影片左右滑過去的那一條一樣（sides.ts），看起來才是一起走。 */
const SLOW = 320;
const EASE = "cubic-bezier(.2,.75,.25,1)";
type Spot = { x: number; k: number };

export type Row = {
  /** 後台改了順序：重畫。一樣就不動。 */
  put(tabs: readonly ReelTab[], on: ReelTab): void;
  /** 亮哪一類；slow＝字慢慢變大、變小，一起移到中間（ms 毫秒）。 */
  mark(t: ReelTab, slow: boolean, ms?: number): void;
  /** 手指正在左右拉：往 t 走了幾成（0～1），字跟著變大變小。沒有 t＝放回原位。 */
  pull(t: ReelTab | undefined, part: number, ms?: number): void;
  /** 現在這一類的下一類（1）、上一類（-1）。頭尾不繞圈。 */
  beside(d: -1 | 1): ReelTab | undefined;
};
export function row(root: HTMLElement): Row {
  const box = $(".tb", root)!;
  const each = () => [...box.querySelectorAll<HTMLElement>("[data-t]")];
  let on: HTMLElement | undefined;
  /** 版面上真正的樣子（沒有另外畫的時候）。 */
  let home: Spot[] = [];
  /** 正在慢慢變的那一次。 */
  let done = 0;
  /** 兩邊還有沒有：有的那一邊淡出。 */
  const edge = () => {
    const left = box.scrollLeft;
    const more = box.scrollWidth - box.clientWidth;
    box.toggleAttribute("data-more", more > 1);
    cls(box, "l", left > 1);
    cls(box, "r", left < more - 1);
  };
  const center = () => {
    if (on && box.scrollWidth > box.clientWidth) box.scrollLeft = on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2;
    edge();
  };
  /** 每一格現在看起來在哪裡（中心點）、字是原本的幾倍。 */
  const look = (): Spot[] => {
    const from = box.getBoundingClientRect().left;
    return each().map((b) => {
      const r = b.getBoundingClientRect();
      return { x: r.left + r.width / 2 - from, k: ((b === on ? BIG : 1) * r.width) / b.offsetWidth };
    });
  };
  const light = (b: HTMLElement) => {
    for (const x of each()) cls(x, "on", x === b);
    on = b;
  };
  /** 版面不動，只把每一格「畫成」在 want 的位置和大小；ms＝慢慢走到版面上真正的樣子。 */
  const paint = (want: readonly Spot[] | null, ms = 0) => {
    each().forEach((b, i) => {
      const [w, h] = [want?.[i], home[i]];
      b.style.transition = ms ? `transform ${ms}ms ${EASE},opacity ${ms}ms` : "none";
      b.style.transform = w && h ? `translate3d(${(w.x - h.x).toFixed(2)}px,0,0) scale(${(w.k / h.k).toFixed(4)})` : "";
      if (w) b.style.setProperty("--u", Math.max(0, w.k - 1).toFixed(3));
      else b.style.removeProperty("--u");
    });
  };
  /** 從現在看起來的樣子，慢慢走到版面上真正的樣子。 */
  const settle = (was: readonly Spot[], ms: number) => {
    paint(null);
    home = look();
    clearTimeout(done);
    done = 0;
    if (still() || was.length !== home.length) return paint(null);
    paint(was);
    void box.offsetWidth;
    paint(null, ms);
    done = window.setTimeout(() => ((done = 0), paint(null)), ms + 40);
  };
  /** 手指正要拉去的那一類，和到了以後每一格的樣子。 */
  let aim: { t: ReelTab; from: Spot[]; to: Spot[] } | null = null;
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
  addEventListener("resize", center);
  const r: Row = {
    put(tabs, t) {
      if (each().map((b) => b.dataset.t).join() !== tabs.join()) html(box, tabsHtml(tabs, t));
      r.mark(t, true);
    },
    mark(t, slow, ms = SLOW) {
      const b = each().find((x) => x.dataset.t === t);
      // 已經正在走過去：不要重來。
      if (b === on && done) return;
      const was = slow && on ? look() : null;
      aim = null;
      paint(null);
      for (const x of each()) x === b ? x.setAttribute("aria-current", "true") : x.removeAttribute("aria-current");
      if (b) light(b);
      center();
      if (was) settle(was, ms);
    },
    pull(t, part, ms = SLOW) {
      if (still()) return;
      if (!t) {
        if (aim) (aim = null), settle(look(), ms);
        return;
      }
      if (aim?.t !== t) {
        const [now, b] = [on, each().find((x) => x.dataset.t === t)];
        if (!now || !b) return;
        clearTimeout(done);
        done = 0;
        paint(null);
        const left = box.scrollLeft;
        home = look();
        // 先排成換過去以後的樣子量一次，馬上排回來；這中間瀏覽器不會畫。
        light(b);
        center();
        const to = look();
        light(now);
        box.scrollLeft = left;
        aim = { t, from: home, to };
      }
      const { from, to } = aim!;
      paint(from.map((a, i) => ({ x: a.x + (to[i]!.x - a.x) * part, k: a.k + (to[i]!.k - a.k) * part })));
    },
    beside: (d) => (d > 0 ? on?.nextElementSibling : on?.previousElementSibling)?.getAttribute("data-t") as ReelTab | undefined,
  };
  return r;
}
