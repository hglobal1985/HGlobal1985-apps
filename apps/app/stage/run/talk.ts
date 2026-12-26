/**
 * 留言面板打開時：影片縮成上方的圓角小卡（高約四成，左右各留 60），邊看邊留言（杜杜龍 2026-12-22）。
 * 小卡右下角一顆靜音、右邊一顆讚，其他的先收起來，也不能換支。
 * k＝面板打開了多少（0～1）：跟著手指一起變，或和面板同時滑過去；只用縮放和移動，播放器不會重新排版。
 * 橫著拿、電腦：留言在右邊那一欄，影片不用縮。
 */
import { icon } from "../view/icons.ts";
import { $, cls, px } from "./dom.ts";

export type Talk = {
  /** ms＝用這麼久滑過去；0＝馬上到（跟著手指）。 */
  set(k: number, ms?: number): void;
  on(): boolean;
  /** 開著別的面板（清單、誰說讚）：影片不縮，播完也先不要換下一支。 */
  hold(on: boolean): void;
  held(): boolean;
  /** 留言面板可以用的地方：直的拿＝小卡下面；橫的拿、電腦＝右邊那一欄。 */
  room(): { top: number; left: number };
};
/** 影片那一塊佔多高。 */
const PART = 0.4;
/** 和面板同一種快慢：上來時彈一下，下去越來越快。 */
const EASE = ["cubic-bezier(.4,0,1,1)", "cubic-bezier(.2,1.1,.3,1)"] as const;

export function talk(root: HTMLElement, page: () => HTMLElement | null, player: () => HTMLElement | null, opened: () => void): Talk {
  let k = 0;
  let mini: HTMLElement | null = null;
  let held = false;
  let t = 0;
  const wide = () => document.documentElement.classList.contains("w");
  const poster = () => $<HTMLElement>(".ps", page() ?? undefined);
  const boxes = () => [poster(), player()].filter((x): x is HTMLElement => !!x);
  const make = () => {
    mini = document.createElement("div");
    mini.className = "mi";
    mini.innerHTML = `<button type="button" class="vo" data-a="mute"></button><button type="button" data-a="like"><i>${icon("like")}</i><span></span></button>`;
    root.append(mini);
    return mini;
  };
  /** 全部放回原來的樣子。 */
  const clear = () => {
    boxes().forEach((b) => (b.style.transform = b.style.borderRadius = b.style.transition = ""));
    mini?.remove();
    mini = null;
  };
  /** 小卡擺在哪裡：縮到上面四成、左右各留 60。 */
  const shrink = (box: HTMLElement, m: HTMLElement, ms: number) => {
    const { clientWidth: W, clientHeight: H } = root;
    const [w, h, top] = [box.offsetWidth, box.offsetHeight, box.offsetTop];
    const safe = parseFloat(getComputedStyle($(".tp", root)!).top) || 8;
    const room = H * PART - safe - 12;
    const s = Math.min((W - 120) / w, room / h, 1);
    const y0 = safe + 4 + (room - h * s) / 2;
    const scale = 1 + (s - 1) * k;
    const y = (y0 - top + (h * s - h) / 2) * k;
    const ease = `${ms}ms ${EASE[k ? 1 : 0]}`;
    for (const b of boxes()) {
      b.style.transition = ms ? `transform ${ease}, border-radius ${ease}` : "none";
      b.style.transform = `translateY(${Math.round(y)}px) scale(${scale})`;
      b.style.borderRadius = `${Math.round((16 / scale) * k)}px`;
    }
    m.style.left = px(W / 2 + (w * s) / 2);
    m.style.top = px(y0 + h * s);
    m.style.transition = ms && k ? "opacity .2s .2s" : "none";
    m.style.opacity = String(Math.max(0, (k - 0.7) / 0.3));
  };
  return {
    on: () => k > 0,
    hold: (on) => void (held = on),
    held: () => held || k > 0,
    room() {
      const r = root.getBoundingClientRect();
      return wide() ? { top: r.top, left: $(".tp", root)!.getBoundingClientRect().right } : { top: Math.round(r.top + r.height * PART), left: 0 };
    },
    set(next, ms = 0) {
      clearTimeout(t);
      const was = k;
      k = Math.min(1, Math.max(0, next));
      const small = k > 0 && !wide();
      cls(root, "tk", small);
      const box = poster();
      if (!box || wide() || (!k && !ms)) clear();
      else {
        shrink(box, mini ?? make(), ms);
        if (!k) t = window.setTimeout(clear, ms);
      }
      if (k && !was) opened();
    },
  };
}
