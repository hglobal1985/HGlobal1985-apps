/**
 * 左下角的資訊先出現三秒，再縮成右邊工具列最上面的小頭像，影片裡的字幕才不會被蓋住（杜杜龍 2026-12-28 選的方案二；同一天改成直式、橫式影片都一樣）。
 * 按小頭像，資訊馬上回來，過三秒又自己縮；頭像下面的加號直接訂閱（buttons.ts 的 sub）。
 * 這裡只管什麼時候縮；長什麼樣子、手機橫著拿的不縮，都在 view/css.ts 的 .mn。
 */
import { cls } from "./dom.ts";

export const TUCK_MS = 3000;
export type Tuck = {
  /** 換到這一頁：資訊完整出現，等影片動了才開始算。 */
  to(page: HTMLElement | null): void;
  /** 影片動了（同一頁叫很多次也只算第一次）。 */
  go(): void;
  /** 按了小頭像。 */
  open(): void;
};

export function tuck(): Tuck {
  let page: HTMLElement | null = null;
  let timer = 0;
  const stop = () => {
    clearTimeout(timer);
    timer = 0;
  };
  const go = () => {
    timer ||= window.setTimeout(() => cls(page, "mn", true), TUCK_MS);
  };
  return {
    to(next) {
      stop();
      // 滑走的那一頁等看不到了才還原，不會在滑的時候跳出來。
      const old = page;
      if (old && old !== next) setTimeout(() => old !== page && cls(old, "mn", false), 400);
      page = next;
      cls(next, "mn", false);
    },
    go,
    open() {
      stop();
      cls(page, "mn", false);
      go();
    },
  };
}
