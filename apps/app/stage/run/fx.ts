/** 按讚的小動畫：大大的讚彈出來，葉子往外飄（杜杜龍 2026-12-22）。連點兩下的位置就是它出現的位置。 */
import { icon } from "../view/icons.ts";
import { fly, px } from "./dom.ts";
import { calm } from "./env.ts";

const LEAF = ["#5DB383", "#F5C842", "#8FCB7A", "#2E8B4E", "#E9F5D8"];
export function leaves(root: HTMLElement, x: number, y: number, far = 90): void {
  if (calm()) return;
  for (let i = 0; i < 10; i++) {
    const e = document.createElement("i");
    e.className = "lf";
    const a = (i / 10) * Math.PI * 2 + Math.random();
    const d = far * (0.55 + Math.random() * 0.6);
    const s = 0.8 + Math.random() * 0.9;
    e.style.cssText = `left:${px(x)};top:${px(y)};background:${LEAF[i % LEAF.length]}`;
    root.append(e);
    const to = (k: number, drop: number) => `translate(${px(Math.cos(a) * d * k)},${px(Math.sin(a) * d * k + drop)}) rotate(${Math.round(a * 57 + k * 260)}deg) scale(${s})`;
    fly(e, [{ transform: "scale(0)", opacity: 1 }, { transform: to(0.8, 0), opacity: 1, offset: 0.45 }, { transform: to(1, 46), opacity: 0 }], { duration: 750 + Math.random() * 350, easing: "cubic-bezier(.2,.7,.4,1)" });
  }
}
export function thumb(root: HTMLElement, x: number, y: number): void {
  const e = document.createElement("i");
  e.className = "ht";
  e.innerHTML = icon("like");
  e.style.cssText = `left:${px(x)};top:${px(y)}`;
  root.append(e);
  const tilt = Math.round(Math.random() * 24 - 12);
  fly(e, [{ transform: `scale(.3) rotate(${tilt}deg)`, opacity: 0 }, { transform: `scale(1.25) rotate(${tilt}deg)`, opacity: 1, offset: 0.25 }, { transform: `scale(1) rotate(${tilt}deg)`, opacity: 1, offset: 0.4 }, { transform: `scale(1) rotate(${tilt}deg)`, opacity: 1, offset: 0.7 }, { transform: `translateY(-60px) scale(1.15) rotate(${tilt}deg)`, opacity: 0 }], { duration: calm() ? 500 : 850 });
  leaves(root, x, y, 110);
}
/** 手機輕輕震一下（「我的 → 設定」可以關）。 */
export function buzz(ms = 8): void {
  try {
    if (JSON.parse(localStorage.getItem("hg:prefs:v1") ?? "{}").buzz !== false) navigator.vibrate?.(ms);
  } catch {
    /* 不能震就算了 */
  }
}
