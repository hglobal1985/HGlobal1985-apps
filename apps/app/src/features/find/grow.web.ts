/** 點封面，它自己長大變成上面的標題；返回時縮回原來那一格。只動 transform 和 opacity。 */
const MS = 260;
const EASE = "cubic-bezier(.22,.8,.24,1)";
/** 剛剛按的那張封面。 */
let from: { el: HTMLElement; at: number } | null = null;
export const pressed = (cover: unknown): void => void (from = cover ? { el: cover as HTMLElement, at: Date.now() } : null);

const calm = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** 大張要縮成多小、移到哪裡，才會剛好蓋在原來那一格上面。 */
function toward(big: HTMLElement, small: HTMLElement): string | null {
  const [a, b] = [small.getBoundingClientRect(), big.getBoundingClientRect()];
  if (!a.width || !b.width || a.bottom < 0 || a.top > innerHeight) return null;
  return `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width}, ${a.height / b.height})`;
}
export function growIn(cover: unknown): void {
  const el = cover as HTMLElement | null;
  if (!el || calm() || !from?.el.isConnected || Date.now() - from.at > 1500) return;
  const start = toward(el, from.el);
  if (start) el.animate([{ transform: start, transformOrigin: "0 0" }, { transform: "none", transformOrigin: "0 0" }], { duration: MS, easing: EASE });
}
export function shrinkOut(cover: unknown): void {
  const el = cover as HTMLElement | null;
  if (!el || calm() || !from?.el.isConnected) return;
  const end = toward(el, from.el);
  if (end) el.animate([{ transform: "none", transformOrigin: "0 0" }, { transform: end, transformOrigin: "0 0" }], { duration: 190, easing: EASE, fill: "forwards" });
}
/** 用鍵盤、讀螢幕的人：打開以後停在「返回」，關掉回到剛剛那一格，不會掉回整頁的最前面。 */
export function focusIn(inside: unknown): void {
  // 重新整理、別人分享的網址：照瀏覽器原本的順序，不搶。
  if (from?.el.isConnected) (inside as HTMLElement | null)?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
}
export function focusBack(inside: unknown): void {
  const now = document.activeElement;
  if (now && now !== document.body && !(inside as HTMLElement | null)?.contains(now)) return;
  if (from?.el.isConnected) from.el.closest<HTMLElement>("a")?.focus({ preventScroll: true });
}
