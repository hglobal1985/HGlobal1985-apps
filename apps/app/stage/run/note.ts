/** 上方那一條小字（點一下開聲音、2 倍速、沒有網路…）和中間的圓鈕（播放、讀取中的瓢蟲）。 */
import { FLY, icon } from "../view/icons.ts";
import { esc } from "../view/text.ts";
import { OFFLINE_MSG } from "../../../../packages/shared/src/errors.ts";
import { $, cls, html } from "./dom.ts";

export type Note = {
  /** 一直留著的：同一個名字後面的蓋掉前面的；空字串＝收掉。 */
  stay(key: "net" | "ask" | "sound" | "feed", words: string, sign?: "mute" | "play" | "again"): void;
  /** 說一下就收。 */
  flash(words: string, ms?: number): void;
  /** 中間的圓鈕：play 停住了、bug 讀取中、空字串＝收掉。small＝剛好蓋住 YouTube 自己的圖示那麼大。 */
  middle(what: "" | "play" | "pause" | "mute" | "bug", small?: boolean): void;
};
const ORDER = ["net", "ask", "feed", "sound"] as const;

/** 沒有網路的時候一直寫著。 */
export function netNote(nt: Note): void {
  const look = () => nt.stay("net", navigator.onLine ? "" : OFFLINE_MSG);
  addEventListener("online", look);
  addEventListener("offline", look);
  look();
}

export function note(root: HTMLElement): Note {
  const line = $(".ms", root)!;
  const mid = $(".bg", root)!;
  const kept = new Map<string, string>();
  let now = "";
  let quick = "";
  let t = 0;
  let what = "";
  const draw = () => {
    const next = quick || (ORDER.map((k) => kept.get(k)).find(Boolean) ?? "");
    if (next !== now) html(line, (now = next) && `<span aria-live="polite">${next}</span>`);
  };
  return {
    stay(key, words, sign) {
      kept.set(key, words && `${sign ? `<i>${icon(sign)}</i>` : ""}${esc(words)}`);
      draw();
    },
    flash(words, ms = 1800) {
      quick = esc(words);
      clearTimeout(t);
      draw();
      t = window.setTimeout(() => ((quick = ""), draw()), ms);
    },
    middle(next, small = false) {
      if (next === what) return;
      what = next;
      cls(mid, "on", !!next);
      if (!next) return; // 圖示留著，淡出的時候才不會先變空的
      html(mid, next === "bug" ? FLY : icon(next));
      cls(mid, "wt", next === "bug");
      cls(mid, "cv", small);
    },
  };
}
