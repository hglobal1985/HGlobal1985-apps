import { Platform } from "react-native";

/**
 * 網址列顯示「短網址」等美化網址，但不讓導覽套件（expo-router）搞混（杜杜龍 2026-12-05 回報：課程頁進過編輯模式、開關過面板後，
 * 按「返回上一頁」會跑到主辦中心頁，而不是原本的課程首頁；中心頁開關過面板後按返回會跑回首頁）。
 *
 * 原因：課程頁、系列頁、書櫃、中心頁會把網址列換成短網址（例如 /136/di-4-jie-…），但導覽套件記的這一頁網址仍是 /course/編號。
 * 之後只要瀏覽器觸發「上一頁」事件回到這一頁（關閉上拉面板、全螢幕看圖、未存提醒都會用 history.back() 退掉多記的那一筆），
 * 導覽套件看到「網址跟它記的不一樣」，就把整個導覽紀錄重設成只有那個網址的一頁——返回鍵以為沒有上一頁，改去 backTo／首頁。
 *
 * 做法（全站一次處理，不用每個頁面自己記）：
 * ① 記下導覽套件自己寫的每一筆紀錄的網址（它每次傳新的 { id }；我們的面板紀錄是 { id, hgSheet… }、換短網址是把目前的 state 原樣傳回，分得開）；
 * ② 每次「上一頁」事件，在導覽套件讀網址之前（本檔在 app/_layout.tsx 最早 import，最先登記監聽），
 *    若目前網址和它記的不同，就先暫時換回它認得的網址，等它處理完（下一個 setTimeout）再換回原本顯示的網址。畫面與網址列看起來都不變。
 * ③ 這段期間其他監聽「上一頁」要讀網址的程式，改用 `shownUrl()` 讀原本顯示的網址。
 * 規則：要把網址列換成美化網址，用 `showUrlAlias(網址)`；自己呼叫 history.replaceState 時第一個參數一定要傳 `window.history.state`（原樣），不可另造 { id }。
 */
const routerPath = new Map<string, string>(); // 紀錄編號 → 導覽套件記的網址（pathname + search + hash）
let swapped: string | null = null; // 暫時換回導覽套件網址時，原本顯示的網址
const here = () => window.location.pathname + window.location.search + window.location.hash;
const idOf = (state: unknown): string | null => {
  const id = (state as { id?: unknown } | null)?.id;
  return typeof id === "string" ? id : null;
};
/** 導覽套件自己寫的紀錄：state 只有 id 一個欄位。 */
const isRouterWrite = (state: unknown) => !!state && typeof state === "object" && Object.keys(state).length === 1 && idOf(state) !== null;

let installed = false;
function install() {
  if (installed || Platform.OS !== "web" || typeof window === "undefined" || !window.history) return;
  installed = true;
  const h = window.history;
  const remember = (state: unknown, url?: string | URL | null) => {
    // 我們自己的程式（短網址、中心頁）都是把「目前的 state 物件」原樣傳回去，只有導覽套件會傳一個新的 { id }。
    if (state === h.state || !isRouterWrite(state)) return;
    const u = url == null ? null : new URL(String(url), window.location.href);
    routerPath.set(idOf(state)!, u ? u.pathname + u.search + u.hash : here());
  };
  const push = h.pushState.bind(h);
  const replace = h.replaceState.bind(h);
  h.pushState = (state: unknown, title: string, url?: string | URL | null) => {
    remember(state, url);
    push(state, title, url);
  };
  h.replaceState = (state: unknown, title: string, url?: string | URL | null) => {
    remember(state, url);
    replace(state, title, url);
  };
  if (isRouterWrite(h.state)) routerPath.set(idOf(h.state)!, here());
  window.addEventListener(
    "popstate",
    () => {
      const id = idOf(h.state);
      const real = id ? routerPath.get(id) : undefined;
      const shown = here();
      if (!real || real === shown) return;
      swapped = shown;
      replace(h.state, "", real);
      setTimeout(() => {
        swapped = null;
        if (idOf(h.state) === id && here() === real) replace(h.state, "", shown);
      }, 0);
    },
    true,
  );
}
install(); // 在 app/_layout.tsx 最早 import：比導覽套件更早登記「上一頁」事件

/** 把目前這一頁的網址列換成美化網址（短網址）；導覽套件仍以原本的網址記這一頁。 */
export function showUrlAlias(alias: string): void {
  if (Platform.OS !== "web" || typeof window === "undefined") return;
  install();
  if (window.location.pathname + window.location.search === alias) return;
  window.history.replaceState(window.history.state, "", alias + window.location.hash);
}

/** 網址列「看起來」的網址（pathname + search）：「上一頁」事件處理期間，網址可能暫時換成導覽套件認得的那個，讀這個才是使用者看到的。 */
export function shownUrl(): string {
  if (typeof window === "undefined") return "";
  if (swapped !== null) {
    const u = new URL(swapped, window.location.href);
    return u.pathname + u.search;
  }
  return window.location.pathname + window.location.search;
}
