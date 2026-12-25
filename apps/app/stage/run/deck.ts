/**
 * 一整疊頁面：用一個 transform 搬動整疊（只有合成器在動，不用重新排版），畫面上只留前一頁到後兩頁。
 * 每一頁的位置是「第幾頁 × 一頁高」；滑很遠以後會重新編號（base），避免座標變得很大、iPhone 變慢。
 */
import { cls } from "./dom.ts";
import { now } from "./env.ts";

export type Deck = {
  /** 現在是第幾頁。 */
  at(): number;
  /** 一頁多高（點）。 */
  h(): number;
  /** 這一頁的位置編號（給播放器的外框用，要和那一頁疊在一起）。 */
  slot(i: number): number;
  page(i: number): HTMLElement | null;
  /** 手指按住：停在現在的位置（包括動畫走到一半）。 */
  grab(): void;
  /** 跟著手指移動多少。 */
  drag(dy: number): void;
  /** 走到第幾頁，花幾毫秒。 */
  settle(i: number, ms: number): void;
  /** 動畫還在走。 */
  moving(): boolean;
  /** 重新來過：清掉全部頁面，從第 i 頁開始。keep＝這一頁的畫面留著。 */
  reset(i: number, keep?: HTMLElement | null): void;
  /** 補上附近幾頁、收掉遠的。 */
  fill(): void;
  /** 清單從第 i 項開始變了：那之後的頁面重畫。 */
  redo(i: number): void;
};

export function deck(el: HTMLElement, opt: { html(i: number): string | null; /** 走到定位、空下來了。 */ rest(): void; /** 換了編號：播放器外框要跟著換。 */ renumber(): void }): Deck {
  const pages = new Map<number, HTMLElement>();
  let at = 0;
  let base = 0;
  let from = 0;
  let dy = 0;
  let busy = 0;
  let timer = 0;
  const h = () => el.clientHeight || innerHeight;
  const place = () => (el.style.transform = `translate3d(0,calc(${(base - at) * 100}% + ${Math.round(dy * 10) / 10}px),0)`);
  const put = (p: HTMLElement, i: number) => {
    p.dataset.i = String(i);
    p.style.setProperty("--i", String(i - base));
  };
  const mark = () => pages.forEach((p, i) => cls(p, "cu", i === at));
  const add = (i: number) => {
    if (i < 0 || pages.has(i)) return;
    const code = opt.html(i);
    if (!code) return;
    const box = document.createElement("template");
    box.innerHTML = code;
    const p = box.content.firstElementChild as HTMLElement;
    put(p, i);
    pages.set(i, p);
    el.append(p);
  };
  const rest = () => {
    clearTimeout(timer);
    busy = 0;
    el.classList.remove("go");
    el.style.transitionDuration = "";
    if (Math.abs(at - base) > 8) {
      base = at;
      pages.forEach((p, i) => put(p, i));
      place();
      opt.renumber();
    }
    opt.rest();
  };
  el.addEventListener("transitionend", (e) => e.target === el && busy && rest());
  const first = el.querySelector<HTMLElement>(".pg");
  if (first) pages.set(0, first);
  mark();

  const d: Deck = {
    at: () => at,
    h,
    slot: (i) => i - base,
    page: (i) => pages.get(i) ?? null,
    grab() {
      if (busy) {
        // 動畫走到一半被按住：從畫面上看到的位置接著走。
        const y = new DOMMatrix(getComputedStyle(el).transform).m42;
        dy = y - (base - at) * h();
        clearTimeout(timer);
        busy = 0;
        el.classList.remove("go");
        el.style.transitionDuration = "";
        place();
      }
      from = dy;
    },
    drag(y) {
      dy = from + y;
      place();
    },
    settle(i, ms) {
      add(i);
      dy += (i - at) * h();
      at = i;
      mark();
      if (Math.abs(dy) < 1 || ms <= 0) {
        dy = 0;
        place();
        return rest();
      }
      // 先讓瀏覽器知道現在的位置，再叫它走到定位。
      place();
      void el.offsetHeight;
      busy = now();
      dy = 0;
      el.style.transitionDuration = `${ms}ms`;
      el.classList.add("go");
      place();
      clearTimeout(timer);
      timer = window.setTimeout(() => busy && rest(), ms + 120); // 有些瀏覽器不報「走完了」
    },
    moving: () => busy > 0,
    reset(i, keep) {
      pages.forEach((p) => p !== keep && p.remove());
      pages.clear();
      at = i;
      base = i;
      dy = 0;
      if (keep) {
        pages.set(i, keep);
        put(keep, i);
      }
      place();
      add(i);
      mark();
      opt.renumber();
    },
    fill() {
      for (const [i, p] of pages) {
        if (i < at - 1 || i > at + 2) {
          p.remove();
          pages.delete(i);
        }
      }
      for (const i of [at, at + 1, at - 1, at + 2]) add(i);
      mark();
    },
    redo(from) {
      pages.forEach((p, i) => i >= from && i !== at && (p.remove(), pages.delete(i)));
    },
  };
  return d;
}
