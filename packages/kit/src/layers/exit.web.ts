/**
 * 從主畫面打開的 App，停在最後一頁又按手機的返回鍵：先說「再按一次就離開」，2.5 秒內再按才真的離開。
 * 用瀏覽器的 CloseWatcher 接返回鍵（安卓），不在瀏覽紀錄裡多塞一筆；沒有這個功能的手機照原本的樣子。
 * 用瀏覽器開的不管：退回上一個網站本來就是對的。
 */
import { canStepBack, layers } from "./platform";

type Watcher = { onclose: (() => void) | null; destroy(): void };
let now: Watcher | null = null;
let resting = 0;

/** 換頁、開關面板以後叫一次：前面還有得退、或有面板開著，就不接返回鍵。 */
export function watchExit(say: () => void): void {
  const W = (window as unknown as { CloseWatcher?: new () => Watcher }).CloseWatcher;
  if (!W || !/Android/.test(navigator.userAgent) || !window.matchMedia("(display-mode: standalone)").matches) return;
  const last = canStepBack() === false && layers.size === 0 && !resting;
  if (!last) {
    now?.destroy();
    now = null;
  } else if (!now) {
    now = new W();
    now.onclose = () => {
      now = null;
      resting = window.setTimeout(() => {
        resting = 0;
        watchExit(say);
      }, 2500);
      say();
    };
  }
}
