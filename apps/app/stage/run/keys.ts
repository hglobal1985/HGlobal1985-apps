/** 電腦：滾輪和鍵盤（上下換支、空白鍵暫停、左右跳 5 秒、M 靜音）。 */
import { newWheelGate, wheelStep } from "./snap.ts";

export type Keys = {
  /** 現在可不可以用（短影音在畫面上、留言面板沒開）。 */
  on(): boolean;
  /** 手指正在畫面上：滾輪先不理。 */
  busy(): boolean;
  step(d: -1 | 1, ms?: number): void;
  tap(): void;
  mute(): void;
  jump(sec: number): void;
};
export function keys(root: HTMLElement, h: Keys): void {
  const gate = newWheelGate();
  root.addEventListener(
    "wheel",
    (e) => {
      if (e.cancelable) e.preventDefault();
      if (e.ctrlKey || h.busy() || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const d = wheelStep(gate, e.deltaMode ? e.deltaY * 30 : e.deltaY, e.timeStamp);
      if (d) h.step(d, 200);
    },
    { passive: false },
  );
  addEventListener("keydown", (e) => {
    const t = e.target as HTMLElement;
    if (!h.on() || e.altKey || e.ctrlKey || e.metaKey || e.isComposing || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable || (t !== document.body && !root.contains(t))) return;
    const k = e.key;
    if (k === "ArrowDown" || k === "PageDown") h.step(1);
    else if (k === "ArrowUp" || k === "PageUp") h.step(-1);
    else if (k === " " && !t.closest("button,a")) h.tap();
    else if (k === "m" || k === "M") h.mute();
    else if (k === "ArrowLeft") h.jump(-5);
    else if (k === "ArrowRight") h.jump(5);
    else return;
    e.preventDefault();
  });
}
