/**
 * 舊版網站留在這個瀏覽器裡的登入（網頁版）。**只讀，不改、不清掉**：換不到新的時，下次打開還能再換。
 * 存放位置照舊版：apps/mobile/src/api/central.ts。
 */
import { SITES } from "../../../shared/src/sites.ts";

const REFRESH = "hglobal.learn.refresh";
const ACCESS = "hglobal.learn.access";
const ACCESS_END = "hglobal.learn.access-expiry";
export type OldLogin = { refresh?: string; access?: string };

const read = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};
/** 會員中心說「這一份早就登出了」的舊登入：記住它的尾巴，以後不再拿它去換（舊的照樣留著，不清掉）。 */
const DEAD = "hg:old-login-dead";
const tail = (t: string): string => t.slice(-12);
const alive = (t: string | null): string | null => (t && read(DEAD) !== tail(t) ? t : null);
/** 有沒有（馬上知道，用來決定先不要畫成訪客）。 */
export const hasOldLogin = (): boolean => !!alive(read(REFRESH));

/** 有些瀏覽器只清 localStorage，舊版另外存了一份在 IndexedDB。讀不到、太久都算沒有，不可以卡住開機。 */
function mirror(): Promise<string | null> {
  return new Promise((ok) => {
    const timer = setTimeout(() => ok(null), 1500);
    const done = (v: unknown) => (clearTimeout(timer), ok(typeof v === "string" && v ? v : null));
    try {
      const open = window.indexedDB.open("hglobal-learn-keep", 1);
      // 沒有這個資料庫就是沒有舊登入：不要替它建一個。
      open.onupgradeneeded = () => open.transaction?.abort();
      open.onerror = () => done(null);
      open.onsuccess = () => {
        try {
          const get = open.result.transaction("kv", "readonly").objectStore("kv").get(REFRESH);
          get.onsuccess = () => (done(get.result), open.result.close());
          get.onerror = () => (done(null), open.result.close());
        } catch {
          done(null);
        }
      };
    } catch {
      done(null);
    }
  });
}
export async function readOldLogin(): Promise<OldLogin | null> {
  const refresh = alive(read(REFRESH) ?? (await mirror()));
  if (!refresh) return null;
  const access = Number(read(ACCESS_END)) > Date.now() + 30_000 ? read(ACCESS) : null;
  return { refresh, ...(access ? { access } : {}) };
}
export function oldLoginDead(old: OldLogin): void {
  try {
    if (old.refresh) window.localStorage.setItem(DEAD, tail(old.refresh));
  } catch {
    /* 存不進去就算了：下次再問一次而已 */
  }
}
/** 全部寰宇 App 都讀得到的小記號：這個瀏覽器在其中一款登入過（會員中心放的，不是登入憑證）。 */
export const signedInBefore = (): boolean => /(?:^|;\s*)hg_was=1/.test(document.cookie);
/**
 * 問會員中心「這個瀏覽器登入過嗎」：在別款寰宇 App 登入過；或舊網站存的登入被瀏覽器自己清掉了（iPhone 好幾天沒打開就會清），會員中心那邊的還在。
 * 回一次性的通行碼；null＝沒登入過；undefined＝這一刻問不到。只有寰宇自己的網域問得到，別的網域瀏覽器不會帶會員中心的 Cookie。
 */
export async function askKnown(): Promise<{ code: string; state: string } | null | undefined> {
  if (!window.location.hostname.endsWith(new URL(SITES.id).hostname.replace(/^\w+/, ""))) return null;
  // 不用 randomUUID：比較舊的 iPhone（15.4 以前）沒有
  const state = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 4000);
  try {
    const res = await fetch(`${SITES.id}/go/ask`, { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ state }), signal: stop.signal });
    if (!res.ok) return undefined;
    const { code } = (await res.json()) as { code?: string | null };
    return code ? { code, state } : null;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}
export const lastProviderSaved = (): string | null => read("hglobal.learn.last-provider");
/** 同一個瀏覽器的好幾個分頁同時打開時，只讓一個去換。 */
export function oneAtATime<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const { locks } = navigator as { locks?: LockManager };
  return locks ? (locks.request(name, fn) as Promise<T>) : fn();
}
/** 讀得到的小記號：上次是不是會員（只用來決定先畫哪一種外框，不是登入憑證）。 */
export const wasMember = (): boolean => /(?:^|;\s*)hg_in=1/.test(document.cookie);
/** 從主畫面圖示打開的（沒有網址列）。 */
export const fromHomeIcon = (): boolean => (navigator as { standalone?: boolean }).standalone === true || window.matchMedia("(display-mode: standalone)").matches;
/** 蘋果的手機、平板、電腦（在 LINE 裡打開的不算：那裡 LINE 登入最快）。 */
export const appleFirst = (): boolean => /iPhone|iPad|Macintosh/.test(navigator.userAgent) && !/\bLine\//i.test(navigator.userAgent);
/** 伺服器留的一句話（登入方式加好了、沒加成功）；讀完就清掉，不會說第二次。 */
export function takeSay(): string | null {
  const v = /(?:^|;\s*)hg_say=([^;]+)/.exec(document.cookie)?.[1];
  if (!v) return null;
  document.cookie = "hg_say=; Max-Age=0; Path=/";
  return decodeURIComponent(v);
}
/** 回到這一頁、可能已經換了人的時候叫 fn：按「上一頁」回到瀏覽器整頁留著的舊畫面；在別的分頁登入、登出了（小記號和畫面上的不一樣）。 */
export function onBackHere(fn: () => void, member: () => boolean): void {
  window.addEventListener("pageshow", (e) => void (e.persisted && fn()));
  document.addEventListener("visibilitychange", () => void (document.visibilityState === "visible" && wasMember() !== member() && fn()));
}
/** 整頁離開去登入。 */
export const goAway = (url: string): void => window.location.assign(url);
export const herePath = (): string => window.location.pathname + window.location.search;
