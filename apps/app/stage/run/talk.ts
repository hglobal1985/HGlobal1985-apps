/**
 * 留言面板打開時：影片縮成上方的圓角小卡（高約四成，左右各留 60），邊看邊留言（杜杜龍 2026-12-22）。
 * 小卡右下角一顆靜音、右邊一顆讚，其他的先收起來，也不能換支。
 * k＝面板打開了多少（0～1），跟著手指一起變；只用縮放和移動，播放器不會重新排版。
 * 橫著拿、電腦：留言在右邊那一欄，影片不用縮。
 */
import { icon } from "../view/icons.ts";
import { $, cls, px } from "./dom.ts";

export type Talk = { set(k: number): void; on(): boolean };
export function talk(root: HTMLElement, page: () => HTMLElement | null, player: () => HTMLElement | null, opened: () => void): Talk {
  let k = 0;
  let mini: HTMLElement | null = null;
  const wide = () => document.documentElement.classList.contains("w");
  const make = () => {
    mini = document.createElement("div");
    mini.className = "mi";
    mini.innerHTML = `<button type="button" class="vo" data-a="mute"></button><button type="button" data-a="like"><i>${icon("like")}</i><span></span></button>`;
    root.append(mini);
    return mini;
  };
  return {
    on: () => k > 0,
    set(next) {
      const was = k;
      k = Math.min(1, Math.max(0, next));
      const poster = $<HTMLElement>(".ps", page() ?? undefined);
      const boxes = [poster, player()].filter((x): x is HTMLElement => !!x);
      const small = k > 0 && !wide();
      cls(root, "tk", small);
      if (!small) {
        boxes.forEach((b) => (b.style.transform = b.style.borderRadius = ""));
        mini?.remove();
        mini = null;
        if (k && !was) opened();
        return;
      }
      if (!poster) return;
      const m = mini ?? make();
      if (!was) opened();
      const { clientWidth: W, clientHeight: H } = root;
      const [w, h, top] = [poster.offsetWidth, poster.offsetHeight, poster.offsetTop];
      const safe = parseFloat(getComputedStyle($(".tp", root)!).top) || 8;
      const room = H * 0.4 - safe - 12;
      const s = Math.min((W - 120) / w, room / h, 1);
      const y0 = safe + 4 + (room - h * s) / 2;
      const scale = 1 + (s - 1) * k;
      const y = (y0 - top + (h * s - h) / 2) * k;
      for (const b of boxes) {
        b.style.transform = `translateY(${Math.round(y)}px) scale(${scale})`;
        b.style.borderRadius = `${Math.round((16 / scale) * k)}px`;
      }
      m.style.left = px(W / 2 + (w * s) / 2);
      m.style.top = px(y0 + h * s);
      m.style.opacity = String(Math.max(0, (k - 0.7) / 0.3));
    },
  };
}
