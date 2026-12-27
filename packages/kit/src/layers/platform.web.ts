/** 返回鍵怎麼接進來（網頁版）。整個網站只有這個檔案可以碰 popstate 和 history。 */
import { tabKv } from "../store/kv.web.ts";
import { HistoryGuard, POS, type Nav } from "./history.ts";
import { LayerStack } from "./stack.ts";
import { installStay, pushed } from "./stay.web.ts";

export const layers = new LayerStack();
let guard: HistoryGuard | null = null;
/** 上一次「換到別筆紀錄」是什麼時候、是不是我們自己的返回鈕。 */
const pop = { at: 0, mine: false };

/** 分頁自己那一頁（/home、/find…）停在第幾筆；上面疊了別的頁時，切分頁要先退回那裡。 */
const base = { at: null as number | null, is: (_path: string): boolean => false };
function noteBase(): void {
  if (!guard) return;
  if (base.is(window.location.pathname)) base.at = guard.pos;
  else if (base.at !== null && guard.pos <= base.at) base.at = null;
}
/**
 * 上面疊了幾頁就退幾頁，回到分頁自己那一頁，再做 then（backed＝真的有退）。
 * 不可以叫換頁程式「全部收掉」：被蓋住的分頁暫時沒有登記，會從頭來過，前一個分頁的紀錄也被蓋掉。
 */
export function toBase(then: (backed: boolean) => void): void {
  const n = guard && base.at !== null ? guard.pos - base.at : 0;
  if (n <= 0) return then(false);
  let done = false;
  const once = () => {
    if (done) return;
    done = true;
    window.removeEventListener("popstate", once);
    then(true);
  };
  // 換頁程式比較早登記，會先把那一頁還原好，才輪到這裡。
  window.addEventListener("popstate", once);
  setTimeout(once, 300);
  pop.mine = true;
  window.history.go(-n);
}

/** 手機鍵盤開著（看得到的範圍比整頁矮很多，而且正在打字）。 */
function hideKeyboard(): boolean {
  const el = document.activeElement as HTMLElement | null;
  const vv = window.visualViewport;
  const typing = !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
  if (!typing || !vv || window.innerHeight - vv.height < 120) return false;
  el.blur();
  return true;
}

/** 開機時呼叫一次，而且要比換頁程式早（先登記的先收到通知，才攔得下來）。isBase＝這個網址是不是分頁自己那一頁。 */
export function installBack(isBase: (path: string) => boolean = () => false): void {
  if (guard) return;
  base.is = isBase;
  const h = window.history;
  const raw = { push: h.pushState.bind(h), replace: h.replaceState.bind(h), go: h.go.bind(h) };
  const nav: Nav = {
    state: () => h.state as unknown,
    push: (s, url) => {
      raw.push(s, "", url);
      pushed();
      noteBase();
    },
    replace: (s, url) => {
      raw.replace(s, "", url);
      noteBase();
    },
    go: raw.go,
    later: (fn, ms) => {
      const t = setTimeout(fn, ms);
      return () => clearTimeout(t);
    },
    hideKeyboard,
  };
  // 這一筆紀錄有我們的記號＝重新載入、被手機收掉又打開、從別的網站退回來；沒有＝新打開的。
  const back = typeof (h.state as Record<string, unknown> | null)?.[POS] === "number";
  const g = (guard = new HistoryGuard(layers, nav, Number(tabKv.get(NEXT)) || 0));
  tabKv.del(NEXT);
  window.addEventListener(
    "popstate",
    (e) => {
      if (g.onPop()) return e.stopImmediatePropagation();
      noteBase();
      pop.at = pop.mine ? 0 : Date.now();
      pop.mine = false;
    },
    { capture: true },
  );
  h.pushState = (s: unknown, _t: string, url?: string | URL | null) => g.onPush(s, url === undefined ? undefined : url === null ? null : String(url));
  h.replaceState = (s: unknown, _t: string, url?: string | URL | null) => g.onReplace(s, url === undefined ? undefined : url === null ? null : String(url));
  installStay(back);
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
/** 整頁重新打開 href（網站有新版時，趁換頁換成新的）：前面的頁還在，返回鈕照樣退得回去。 */
const NEXT = "hg-pos";
export function openWhole(href: string): void {
  tabKv.set(NEXT, String((guard?.pos ?? 0) + 1));
  window.location.assign(href);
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
let asking = 0;
/** 填到一半、還在上傳時，關分頁、重新整理前由瀏覽器先問一次。開幾次就要關幾次：表單存好了，不會把別人還在傳的提醒也關掉。 */
export function warnUnload(on: boolean): void {
  asking = Math.max(0, asking + (on ? 1 : -1));
  if (asking) window.addEventListener("beforeunload", ask);
  else window.removeEventListener("beforeunload", ask);
}
let holding = 0;
/** 有東西在背後傳：自己換新版會把它打斷，先不要換。不會跳出來問他。開幾次就要關幾次。 */
export const holdPage = (on: boolean): void => void (holding = Math.max(0, holding + (on ? 1 : -1)));
/** 現在整頁重新載入會弄丟東西：填到一半、還在上傳。 */
export const pageHeld = (): boolean => asking + holding > 0;
