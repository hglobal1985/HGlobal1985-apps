/**
 * 在影片上左右滑＝換上面的分類（杜杜龍 2026-12-27）：往左滑下一個、往右滑上一個，畫面跟著手指走，放開才決定。
 * 正在看的整疊頁面和隔壁那一類的第一頁並排，一起往旁邊移；到定位才真的換過去，不多開播放器。
 * 上下滑的時候這裡什麼都不做，整疊頁面身上也沒有留下任何樣式。
 */
import type { ReelTab } from "../../../../packages/shared/src/stage.ts";
import { $ } from "./dom.ts";
import { rubber, settleMs, stepOf } from "./snap.ts";

export type Sides = { start(): boolean; move(dx: number): void; end(dx: number, v: number): void; /** 正在滑過去。 */ moving(): boolean; /** 左右兩類先準備好，d 那一邊先（省流量的手機不做）；每好一類就做 then。 */ warm(d: -1 | 1, then: () => void): void };
export type SidesHost = {
  /** 現在可不可以換（留言面板開著不行）。 */
  can(): boolean;
  beside(d: -1 | 1): ReelTab | undefined;
  /** 隔壁那一類會先看到的那一頁長什麼樣子。 */
  look(t: ReelTab): string;
  /** 還沒準備好就去準備；好了（或失敗）才算完。 */
  ready(t: ReelTab): Promise<void>;
  /** 手指正往這一類拉、它的清單好了：那一支先在後面動起來。沒有 t＝放回來了。 */
  aim(t?: ReelTab): void;
  /** 放開手、決定要換了：先停下現在這一支，上面亮新的那一類。 */
  leave(t: ReelTab, ms: number): void;
  /** 上面那一排的字跟著手指變大變小：往 t 走了幾成（0～1）；沒有 t＝放回原位，用 ms 毫秒。 */
  pull(t: ReelTab | undefined, part: number, ms?: number): void;
  /** 真的換過去。 */
  go(t: ReelTab): void;
};
/** 換分類是大動作：至少移動這麼多才算，手抖不算。 */
const LEAST = 24;
/** 換過去以後，等新的封面畫好才拿掉旁邊那一張；最多等這麼久。 */
const PAINT_MS = 150;

export function sides(root: HTMLElement, h: SidesHost): Sides {
  const ar = $(".ar", root)!;
  let nx: HTMLElement | null = null;
  let to: ReelTab | undefined;
  let busy = false;
  const width = () => ar.clientWidth || innerWidth;
  const at = (x: number, d: number, ms: number) => {
    for (const [el, off] of [[ar, 0], [nx, d * width()]] as const) {
      if (!el) continue;
      el.style.transition = ms ? `transform ${ms}ms cubic-bezier(.2,.75,.25,1)` : "none";
      el.style.transform = `translate3d(${Math.round((x + off) * 10) / 10}px,0,0)`;
    }
  };
  const clear = () => {
    nx?.remove();
    nx = null;
    to = undefined;
    ar.style.transform = ar.style.transition = "";
  };
  /** 旁邊那一張換成第 d 邊的那一類。 */
  const aside = (d: -1 | 1) => {
    const t = h.beside(d);
    if (t === to) return;
    nx?.remove();
    nx = null;
    to = t;
    if (!t) return h.aim();
    const box = document.createElement("div");
    box.className = "ar nx";
    box.setAttribute("aria-hidden", "true");
    box.innerHTML = h.look(t);
    ar.after((nx = box));
    h.aim(t);
    void h.ready(t).then(() => nx === box && ((box.innerHTML = h.look(t)), h.aim(t)));
  };
  /** 走到定位再做 f。瀏覽器不報「走完了」也會做。 */
  const after = (ms: number, f: () => void) => setTimeout(f, ms + 20);
  return {
    moving: () => busy,
    start: () => !busy && h.can(),
    warm(d, then) {
      if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
      const [a, b] = [h.beside(d), h.beside(-d as -1 | 1)];
      void (a ? h.ready(a).then(then) : Promise.resolve()).then(() => (b && h.beside(-d as -1 | 1) === b ? h.ready(b) : undefined));
    },
    move(dx) {
      const d = dx < 0 ? 1 : -1;
      if (dx) aside(d);
      at(to ? dx : rubber(dx, width()), d, 0);
      h.pull(to, Math.min(1, Math.abs(dx) / width()));
    },
    end(dx, v) {
      const w = width();
      const d = dx < 0 ? 1 : -1;
      const t = Math.abs(dx) >= LEAST && stepOf({ dy: dx, v, h: w }) === d ? to : undefined;
      const ms = settleMs(t ? w - Math.abs(dx) : dx, t ? v : 0);
      busy = true;
      void ar.offsetWidth;
      if (!t) {
        h.aim();
        at(0, d, ms);
        h.pull(undefined, 0, ms);
        return void after(ms, () => ((busy = false), clear()));
      }
      h.leave(t, ms);
      at(-d * w, d, ms);
      after(ms, () => {
        h.go(t);
        const img = $<HTMLImageElement>(".pg.cu .ps img", ar);
        void Promise.race([img?.decode?.().catch(() => undefined), new Promise((ok) => setTimeout(ok, img ? PAINT_MS : 0))]).then(() => ((busy = false), clear()));
      });
    },
  };
}
