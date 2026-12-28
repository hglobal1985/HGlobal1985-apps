/** 最下面那條時間軸：平常 9 點高、很明顯（杜杜龍 2026-12-28），碰到再變粗、出現小瓢蟲和時間；拖到哪放開就從哪裡播。 */
import { $, cls, clamp, text } from "./dom.ts";
import { now } from "./env.ts";

export type Bar = {
  /** 這一段多長；0＝不是影片，收起來。 */
  of(len: number): void;
  /** 播到第幾秒、現在有沒有在動、幾倍速。 */
  at(sec: number, moving: boolean, rate?: number): void;
  dragging(): boolean;
};
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function bar(root: HTMLElement, seek: (sec: number) => void): Bar {
  const el = $(".br", root)!;
  const fill = $("b", el)!;
  const bug = $("i", el)!;
  const time = $("u", el)!;
  let len = 0;
  let sec0 = 0;
  let t0 = 0;
  let going = false;
  let speed = 1;
  let id = -1;
  let to = 0;
  /**
   * 交給瀏覽器自己從現在的位置滑到最後（合成器在跑，不用每一格都算）；
   * 每秒回報四次的秒數只拿來對時，差超過 0.35 秒才重新設。
   */
  const set = (sec: number, moving: boolean) => {
    [sec0, t0, going] = [sec, now(), moving];
    fill.style.transition = "none";
    fill.style.transform = `scaleX(${clamp(sec / len, 0, 1)})`;
    if (!moving) return;
    void fill.offsetWidth;
    fill.style.transition = `transform ${Math.max(0.1, (len - sec) / speed)}s linear`;
    fill.style.transform = "scaleX(1)";
  };
  const show = (e: PointerEvent) => {
    const b = el.getBoundingClientRect();
    const p = clamp((e.clientX - b.left) / b.width, 0, 1);
    to = p * len;
    fill.style.transition = "none";
    fill.style.transform = `scaleX(${p})`;
    bug.style.transform = `translateX(${p * b.width}px)`;
    text(time, `${clock(to)} / ${clock(len)}`);
  };
  el.addEventListener("pointerdown", (e) => {
    if (!len || id >= 0) return;
    id = e.pointerId;
    el.setPointerCapture(id);
    cls(el, "dg", true);
    show(e);
  });
  el.addEventListener("pointermove", (e) => e.pointerId === id && show(e));
  const done = (e: PointerEvent, ok: boolean) => {
    if (e.pointerId !== id) return;
    id = -1;
    cls(el, "dg", false);
    if (ok) seek(Math.min(to, len - 0.6));
    set(ok ? to : sec0, going);
  };
  el.addEventListener("pointerup", (e) => done(e, true));
  el.addEventListener("pointercancel", (e) => done(e, false));
  return {
    of(n) {
      len = n;
      el.hidden = !n;
      if (n) set(0, false);
    },
    at(sec, moving, rate = speed) {
      if (!len || id >= 0) return;
      const drift = Math.abs(sec0 + (going ? ((now() - t0) / 1000) * speed : 0) - sec);
      const changed = moving !== going || rate !== speed;
      speed = rate;
      if (changed || drift > 0.35) set(sec, moving);
    },
    dragging: () => id >= 0,
  };
}
