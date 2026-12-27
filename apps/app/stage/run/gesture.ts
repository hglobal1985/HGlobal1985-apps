/**
 * 手勢：上下滑、左右滑、點一下、連點兩下、長按。只回報發生什麼事，不決定要做什麼。
 * 從按鈕上開始滑也算滑動（那一下就不算按到按鈕）。滑鼠也能拖。
 */
import { now } from "./env.ts";
import { Speed } from "./snap.ts";

export type Gesture = {
  /** 手指碰到了。回傳 true＝影片還在換，手指底下的不是剛剛那一支，這一下不算點（才不會讚到別支）。 */
  down(): boolean;
  /** 開始上下滑（回傳 false＝現在不准滑，例如留言面板開著）。 */
  start(): boolean;
  move(dy: number): void;
  end(dy: number, v: number): void;
  /** 左右滑（換分類）：開始（回傳 false＝不准）、移動、放開。 */
  side: { start(): boolean; move(dx: number): void; end(dx: number, v: number): void };
  tap(x: number, y: number): void;
  double(x: number, y: number): void;
  hold(on: boolean): void;
};
const SLOP = 8;
const HOLD_MS = 380;
/** 滑完、長按完，瀏覽器補送的那一下 click 多久內不算。 */
const EAT_MS = 350;
/** 等多久確定不是連點兩下。 */
const DOUBLE_MS = 230;
/** 從螢幕最左邊這麼寬以內開始往旁邊滑，是手機自己的「回上一頁」，不算換分類。在主選單、分類那一排上面滑的也不算。 */
const EDGE = 24;
/** 橫的要比直的明顯多這麼多倍才算左右滑：斜斜的和以前一樣什麼都不做。 */
const FLAT = 1.3;

export function gesture(el: HTMLElement, g: Gesture): { /** 手指現在在畫面上。 */ touching(): boolean } {
  let id = -1;
  let x0 = 0;
  let y0 = 0;
  let mode: "" | "down" | "drag" | "side" | "hold" | "no" = "";
  let holdT = 0;
  let tapT = 0;
  let last = { t: -1e9, x: 0, y: 0 };
  let eat = 0;
  let speed = new Speed();
  /** 可以按的東西、時間軸：點一下交給它自己處理。 */
  const button = (t: EventTarget | null) => (t as Element | null)?.closest?.("button,a,[data-own]") ?? null;

  const finish = (e: PointerEvent, cancel: boolean) => {
    if (e.pointerId !== id) return;
    clearTimeout(holdT);
    const was = mode;
    id = -1;
    mode = "";
    if (was === "hold") g.hold(false);
    if (was === "drag") {
      speed.add(e.timeStamp, e.clientY);
      g.end(cancel ? 0 : e.clientY - y0, cancel ? 0 : speed.get(e.timeStamp));
    }
    if (was === "side") {
      speed.add(e.timeStamp, e.clientX);
      g.side.end(cancel ? 0 : e.clientX - x0, cancel ? 0 : speed.get(e.timeStamp));
    }
    // 滑完、長按完的那一下不算「點」。
    if (was) eat = was === "down" ? eat : now() + EAT_MS;
  };
  el.addEventListener("pointerdown", (e) => {
    const moving = g.down();
    if (id >= 0 || (e.pointerType === "mouse" && e.button !== 0) || (e.target as Element).closest("[data-own]")) return;
    id = e.pointerId;
    x0 = e.clientX;
    y0 = e.clientY;
    mode = "down";
    eat = moving ? now() + HOLD_MS + EAT_MS : 0;
    speed = new Speed();
    speed.add(e.timeStamp, y0);
    clearTimeout(holdT);
    if (!button(e.target))
      holdT = window.setTimeout(() => {
        if (mode !== "down") return;
        mode = "hold";
        g.hold(true);
      }, HOLD_MS);
  });
  el.addEventListener("pointermove", (e) => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - x0;
    const dy = e.clientY - y0;
    if (mode === "down") {
      if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
      clearTimeout(holdT);
      if (Math.abs(dy) <= Math.abs(dx)) {
        if (x0 < EDGE || (e.target as Element).closest(".nv,.tb[data-more]") || Math.abs(dx) < Math.abs(dy) * FLAT || !g.side.start()) return void (mode = "no");
        mode = "side";
        x0 = e.clientX;
        speed = new Speed();
        if (e.pointerType === "mouse") el.setPointerCapture(id);
        return;
      }
      if (!g.start()) return void (mode = "no");
      mode = "drag";
      // 從這裡開始算，畫面不會先跳一下。
      y0 = e.clientY;
      speed = new Speed();
      if (e.pointerType === "mouse") el.setPointerCapture(id);
    }
    if (mode === "side") {
      speed.add(e.timeStamp, e.clientX);
      return g.side.move(e.clientX - x0);
    }
    if (mode !== "drag") return;
    speed.add(e.timeStamp, e.clientY);
    g.move(e.clientY - y0);
  });
  el.addEventListener("pointerup", (e) => finish(e, false));
  el.addEventListener("pointercancel", (e) => finish(e, true));
  // 在外面放開滑鼠。
  addEventListener("blur", () => id >= 0 && finish(new PointerEvent("pointercancel", { pointerId: id }), true));
  el.addEventListener("dragstart", (e) => e.preventDefault());
  el.addEventListener("contextmenu", (e) => (e as PointerEvent).pointerType !== "mouse" && e.preventDefault());
  // iPhone：不讓瀏覽器自己做雙指縮放、整頁彈跳。最上面那一排分類除外：左右撥交給瀏覽器，才會順。
  for (const k of ["gesturestart", "touchmove"]) el.addEventListener(k, (e) => e.cancelable && !(k === "touchmove" && (e.target as Element).closest?.(".tb[data-more]")) && e.preventDefault(), { passive: false });

  el.addEventListener(
    "click",
    (e) => {
      if (now() < eat) {
        eat = 0;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (button(e.target)) return;
      const t = now();
      const [x, y] = [e.clientX, e.clientY];
      clearTimeout(tapT);
      if (t - last.t < DOUBLE_MS + 90 && Math.hypot(x - last.x, y - last.y) < 60) {
        last.t = -1e9;
        return g.double(x, y);
      }
      last = { t, x, y };
      tapT = window.setTimeout(() => g.tap(x, y), DOUBLE_MS);
    },
    true,
  );
  return { touching: () => id >= 0 };
}
