/**
 * 影片後面那一片模糊的顏色。
 * 不用整片即時模糊（iPhone 很吃力）：把封面縮成很小的一張再放大，看起來一樣、幾乎不花力氣。兩張輪流，換支時淡入淡出。
 */
import { $, cls } from "./dom.ts";

export function ambient(root: HTMLElement): (img: HTMLImageElement | null, tiny?: string) => void {
  const first = $("i.am", root);
  const two = [0, 1].map(() => {
    const c = document.createElement("canvas");
    c.width = 18;
    c.height = 36;
    c.className = "am";
    root.prepend(c);
    return c;
  });
  const step = document.createElement("canvas");
  step.width = 6;
  step.height = 12;
  let use = 0;
  let turn = 0;
  const draw = (src: CanvasImageSource, w: number, h: number) => {
    const c = two[(use ^= 1)]!;
    const [a, b] = [step.getContext("2d"), c.getContext("2d")];
    if (!a || !b || !w || !h) return;
    for (const x of [a, b]) x.imageSmoothingEnabled = true;
    // 裁成直的：只取封面中間那一條。
    const cw = Math.min(w, h * 0.62);
    try {
      a.drawImage(src, (w - cw) / 2, 0, cw, h, 0, 0, step.width, step.height);
      b.drawImage(step, 0, 0, c.width, c.height);
    } catch {
      return; // 圖壞了就留著上一張
    }
    cls(c, "on", true);
    cls(two[use ^ 1], "on", false);
    cls(first, "on", false);
  };
  return (img, tiny) => {
    const me = ++turn;
    const go = (i: HTMLImageElement) => me === turn && draw(i, i.naturalWidth, i.naturalHeight);
    if (img?.complete && img.naturalWidth) return go(img);
    if (tiny) {
      const t = new Image();
      t.onload = () => go(t);
      t.src = tiny;
    } else img?.addEventListener("load", () => go(img), { once: true });
  };
}
