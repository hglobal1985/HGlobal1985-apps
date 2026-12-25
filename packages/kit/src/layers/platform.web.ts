/** 返回鍵怎麼接進來（網頁版）。整個網站只有這個檔案可以碰 popstate 和 history。 */
import { HistoryGuard, type Nav } from "./history.ts";
import { LayerStack } from "./stack.ts";

export const layers = new LayerStack();
let guard: HistoryGuard | null = null;
/** 上一次「換到別筆紀錄」是什麼時候、是不是我們自己的返回鈕。 */
const pop = { at: 0, mine: false };

/** 手機鍵盤開著（看得到的範圍比整頁矮很多，而且正在打字）。 */
function hideKeyboard(): boolean {
  const el = document.activeElement as HTMLElement | null;
  const vv = window.visualViewport;
  const typing = !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
  if (!typing || !vv || window.innerHeight - vv.height < 120) return false;
  el.blur();
  return true;
}

/** 開機時呼叫一次，而且要比換頁程式早（先登記的先收到通知，才攔得下來）。 */
export function installBack(): void {
  if (guard) return;
  const h = window.history;
  const raw = { push: h.pushState.bind(h), replace: h.replaceState.bind(h), go: h.go.bind(h) };
  const nav: Nav = {
    state: () => h.state as unknown,
    push: (s, url) => raw.push(s, "", url),
    replace: (s, url) => raw.replace(s, "", url),
    go: raw.go,
    later: (fn, ms) => {
      const t = setTimeout(fn, ms);
      return () => clearTimeout(t);
    },
    hideKeyboard,
  };
  const g = (guard = new HistoryGuard(layers, nav));
  window.addEventListener(
    "popstate",
    (e) => {
      if (g.onPop()) return e.stopImmediatePropagation();
      pop.at = pop.mine ? 0 : Date.now();
      pop.mine = false;
    },
    { capture: true },
  );
  h.pushState = (s: unknown, _t: string, url?: string | URL | null) => g.onPush(s, url === undefined ? undefined : url === null ? null : String(url));
  h.replaceState = (s: unknown, _t: string, url?: string | URL | null) => g.onReplace(s, url === undefined ? undefined : url === null ? null : String(url));
  h.go = (n = 0) => (n === 0 ? raw.go(0) : g.onGo(n));
  h.back = () => g.onGo(-1);
  h.forward = () => g.onGo(1);
  // 電腦鍵盤的 Esc 也算返回；正在選字（注音、拼音）時不算。要在最外面先聽：輸入框會把按鍵攔下來不往外傳。
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Escape" || e.isComposing || e.defaultPrevented) return;
      const top = layers.top();
      if (top) {
        e.preventDefault();
        top.close();
      }
    },
    { capture: true },
  );
}
/** 前面還有沒有我們自己的頁面可以退。 */
export const canStepBack = (): boolean | null => (guard ? guard.pos > 0 : null);
export function stepBack(): void {
  pop.mine = true;
  window.history.back();
}
/** 剛剛那次退回是不是手指從邊緣滑的：iPhone 會自己把畫面滑過去，我們再放一次動畫就變成滑兩次。 */
export const cameByGesture = (): boolean => /iPhone|iPad|Macintosh.*Mobile/.test(navigator.userAgent) && Date.now() - pop.at < 400;

const ask = (e: BeforeUnloadEvent) => e.preventDefault();
/** 填到一半時，關分頁、重新整理前由瀏覽器先問一次。 */
export function warnUnload(on: boolean): void {
  if (on) window.addEventListener("beforeunload", ask);
  else window.removeEventListener("beforeunload", ask);
}
