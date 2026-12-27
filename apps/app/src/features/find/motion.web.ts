/** 找課頁的動作（網頁版）：只動位移、旋轉、縮放、透明度，交給瀏覽器做，不會卡。說明看 motion.ts。 */
import type { HostInstance } from "react-native";
import { z } from "@kit/theme";

export type Spots = ReadonlyMap<string, { x: number; y: number; w: number }>;
type Box = HostInstance | null;
const el = (b: Box): HTMLElement | null => b as unknown as HTMLElement | null;
const OUT = "cubic-bezier(.2,.9,.3,1)";
const calm = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;

const flyers = (b: Box): HTMLElement[] => [...(el(b)?.querySelectorAll<HTMLElement>("[data-fly]") ?? [])];
const spot = (x: HTMLElement) => {
  const r = x.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width };
};
export const spotsIn = (b: Box): Spots => new Map(flyers(b).map((x) => [x.dataset.fly!, spot(x)]));
/** 飛的是替身：放在最外面，不會被那一排圖示的框切掉；飛到了就拿掉，換本尊出現。 */
export function flyFrom(b: Box, from: Spots): void {
  if (calm()) return;
  // 先全部量好再動，才不會一邊量一邊重排。
  const list = flyers(b).map((x) => ({ x, a: from.get(x.dataset.fly!), r: x.getBoundingClientRect() })).filter(({ a, r }) => a && r.width && r.right > 0 && r.left < innerWidth && r.top < innerHeight);
  list.forEach(({ x, a, r }, i) => {
    const twin = x.cloneNode(true) as HTMLElement;
    delete twin.dataset.fly;
    twin.inert = true;
    Object.assign(twin.style, { position: "fixed", left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: "0", pointerEvents: "none", zIndex: String(z.fab) });
    document.body.append(twin);
    const k = Math.min(1.6, Math.max(0.5, a!.w / r.width));
    const time = { duration: 360, delay: i * 14, easing: OUT, fill: "both" } as const;
    x.animate([{ opacity: 0 }, { opacity: 0 }], { duration: time.duration + time.delay });
    const run = twin.animate([{ transform: `translate(${a!.x - r.left - r.width / 2}px, ${a!.y - r.top - r.height / 2}px) scale(${k})` }, { transform: "none" }], time);
    run.onfinish = run.oncancel = () => twin.remove();
  });
}
export function slideIn(b: Box, by: 1 | -1): void {
  if (!calm()) el(b)?.animate([{ transform: `translateX(${by * 90}px)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 240, easing: OUT });
}

const TILT = "perspective(900px)";
export function turnAway(b: Box, done: () => void): void {
  const x = el(b);
  if (!x || calm()) return done();
  x.animate([{ transform: `${TILT} rotateY(0)` }, { transform: `${TILT} rotateY(90deg)` }], { duration: 130, easing: "ease-in", fill: "forwards" }).onfinish = done;
}
export function turnBack(b: Box): void {
  const x = el(b);
  if (!x || calm()) return;
  for (const a of x.getAnimations()) a.cancel();
  x.animate([{ transform: `${TILT} rotateY(90deg)` }, { transform: `${TILT} rotateY(0)` }], { duration: 170, easing: OUT });
}
export function flipIn(b: Box): void {
  if (!calm()) el(b)?.animate([{ transform: `${TILT} rotateY(-90deg) scale(.7)` }, { transform: `${TILT} rotateY(0) scale(1)` }], { duration: 240, easing: "cubic-bezier(.2,1.2,.4,1)" });
}
export function flipOut(b: Box, done: () => void): void {
  const x = el(b);
  if (!x || calm()) return done();
  x.animate([{ transform: `${TILT} rotateY(0) scale(1)` }, { transform: `${TILT} rotateY(-90deg) scale(.7)` }], { duration: 120, easing: "ease-in", fill: "forwards" }).onfinish = done;
}

export function shakeLid(b: Box): void {
  if (calm()) return;
  const at = (y: number, r: number) => ({ transform: `translateY(${y}px) rotate(${r}deg)` });
  el(b)?.animate([at(0, 0), at(-3, -3), at(0, 2), at(-5, 4), at(0, -2), at(0, 0)], { duration: 420, iterations: Infinity });
}
export function popLid(b: Box): void {
  const x = el(b);
  if (!x || calm()) return;
  for (const a of x.getAnimations()) a.cancel();
  x.animate([{ transform: "none", opacity: 1 }, { transform: "translate(70px, -190px) rotate(38deg)", opacity: 0 }], { duration: 260, easing: "cubic-bezier(.3,.6,.4,1)", fill: "forwards" });
}

/** 離左右邊這麼近開始的不接：那是 iPhone 的「返回上一頁」。 */
const EDGE = 24;
/** 拖過這麼遠，或是甩得夠快，就換下一區。 */
const FAR = 56;
const FAST = 0.45;
export function dragSide(b: Box, { on, still }: { on: (by: 1 | -1) => void; still: boolean }): () => void {
  const x = el(b);
  if (!x) return () => undefined;
  let from: { x: number; y: number; at: number } | null = null;
  let side = false;
  let busy = false;
  const quiet = still || calm();
  const put = (dx: number) => {
    if (!quiet) x.style.transform = dx ? `translateX(${dx}px)` : "";
  };
  const home = (dx: number) => {
    put(0);
    if (!quiet && dx) x.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], { duration: 200, easing: OUT });
  };
  const start = (e: TouchEvent) => {
    const t = e.touches[0]!;
    if (side) home(0);
    side = false;
    from = !busy && e.touches.length === 1 && t.clientX > EDGE && t.clientX < innerWidth - EDGE ? { x: t.clientX, y: t.clientY, at: e.timeStamp } : null;
  };
  const move = (e: TouchEvent) => {
    if (!from) return;
    const t = e.touches[0]!;
    const [dx, dy] = [t.clientX - from.x, t.clientY - from.y];
    if (!side) {
      // 先往上下動的是捲頁面，這一次就不接了。
      if (Math.abs(dy) > 10 && Math.abs(dy) * 1.4 > Math.abs(dx)) return void (from = null);
      if (Math.abs(dx) < 12) return;
      side = true;
    }
    put(dx);
  };
  const end = (e: TouchEvent) => {
    const a = from;
    from = null;
    if (!a || !side) return;
    side = false;
    const dx = e.changedTouches[0]!.clientX - a.x;
    if (e.type === "touchcancel" || (Math.abs(dx) < FAR && Math.abs(dx) / (e.timeStamp - a.at) < FAST)) return home(dx);
    const by = dx < 0 ? 1 : -1;
    if (quiet) return on(by);
    busy = true;
    x.animate([{ transform: `translateX(${dx}px)`, opacity: 1 }, { transform: `translateX(${dx - by * 120}px)`, opacity: 0 }], { duration: 110, easing: "ease-in" }).onfinish = () => {
      busy = false;
      put(0);
      on(by);
    };
  };
  const how = { passive: true } as const;
  x.addEventListener("touchstart", start, how);
  x.addEventListener("touchmove", move, how);
  x.addEventListener("touchend", end, how);
  x.addEventListener("touchcancel", end, how);
  return () => {
    x.removeEventListener("touchstart", start);
    x.removeEventListener("touchmove", move);
    x.removeEventListener("touchend", end);
    x.removeEventListener("touchcancel", end);
  };
}
export function onRelease(run: () => void): () => void {
  const list = ["pointerup", "pointercancel"] as const;
  for (const t of list) window.addEventListener(t, run, true);
  return () => list.forEach((t) => window.removeEventListener(t, run, true));
}
