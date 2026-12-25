/**
 * 留言面板打開時：影片縮成上方的圓角小卡（高約四成，左右各留 60），邊看邊留言。
 * k＝面板打開了多少（0～1），跟著手指一起變；只用縮放和移動，播放器不會重新排版。
 */
import { $, cls } from "./dom.ts";

export type Talk = { set(k: number): void; on(): boolean };
export function talk(root: HTMLElement, page: () => HTMLElement | null, player: () => HTMLElement | null): Talk {
  let k = 0;
  return {
    on: () => k > 0,
    set(next) {
      const was = k;
      k = Math.min(1, Math.max(0, next));
      const poster = $<HTMLElement>(".ps", page() ?? undefined);
      const boxes = [poster, player()].filter((x): x is HTMLElement => !!x);
      if (!k) {
        cls(root, "tk", false);
        boxes.forEach((b) => (b.style.transform = b.style.borderRadius = ""));
        return;
      }
      if (!was) cls(root, "tk", true);
      if (!poster) return;
      const { clientWidth: W, clientHeight: H } = root;
      const [w, h, top] = [poster.offsetWidth, poster.offsetHeight, poster.offsetTop];
      const safe = parseFloat(getComputedStyle($(".tp", root)!).top) || 8;
      const room = H * 0.4 - safe - 12;
      const s = Math.min((W - 120) / w, room / h, 1);
      const scale = 1 + (s - 1) * k;
      const y = (safe + 4 + (room - h * s) / 2 - top + (h * s - h) / 2) * k;
      for (const b of boxes) {
        b.style.transform = `translateY(${Math.round(y)}px) scale(${scale})`;
        b.style.borderRadius = `${Math.round((16 / scale) * k)}px`;
      }
    },
  };
}
