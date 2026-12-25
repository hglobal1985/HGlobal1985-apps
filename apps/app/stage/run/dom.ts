/** 小工具：找元素、改字、開關樣式。全部都「一樣就不動」，不讓瀏覽器白算。 */
export const $ = <T extends Element = HTMLElement>(sel: string, from: ParentNode = document): T | null => from.querySelector<T>(sel);
export const cls = (el: Element | null | undefined, name: string, on: boolean): void => {
  if (el && el.classList.contains(name) !== on) el.classList.toggle(name, on);
};
export const text = (el: Element | null | undefined, v: string): void => {
  if (el && el.textContent !== v) el.textContent = v;
};
export const html = (el: Element | null | undefined, v: string): void => {
  if (el) el.innerHTML = v;
};
export const px = (n: number): string => `${Math.round(n * 10) / 10}px`;
export const clamp = (n: number, a: number, b: number): number => Math.min(b, Math.max(a, n));
/** 動一下就收走的小動畫；瀏覽器不支援或使用者關掉動態就直接收走。 */
export function fly(el: Element, frames: Keyframe[], opt: KeyframeAnimationOptions): void {
  const done = () => el.remove();
  try {
    el.animate(frames, opt).onfinish = done;
  } catch {
    done();
  }
}
