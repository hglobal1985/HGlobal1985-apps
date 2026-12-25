/**
 * 舊版網站留在這個瀏覽器裡的登入（網頁版）。**只讀，不改、不清掉**：換不到新的時，下次打開還能再換。
 * 存放位置照舊版：apps/mobile/src/api/central.ts。
 */
const REFRESH = "hglobal.learn.refresh";
const ACCESS = "hglobal.learn.access";
const ACCESS_END = "hglobal.learn.access-expiry";
export type OldLogin = { refreshToken?: string; accessToken?: string };

const read = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};
/** 有沒有（馬上知道，用來決定先不要畫成訪客）。 */
export const hasOldLogin = (): boolean => !!read(REFRESH);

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
  const refreshToken = read(REFRESH) ?? (await mirror());
  const accessToken = Number(read(ACCESS_END)) > Date.now() + 30_000 ? (read(ACCESS) ?? undefined) : undefined;
  return refreshToken || accessToken ? { ...(refreshToken ? { refreshToken } : {}), ...(accessToken ? { accessToken } : {}) } : null;
}
export const lastProviderSaved = (): string | null => read("hglobal.learn.last-provider");
/** 同一個瀏覽器的好幾個分頁同時打開時，只讓一個去換。 */
export function oneAtATime<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const { locks } = navigator as { locks?: LockManager };
  return locks ? (locks.request(name, fn) as Promise<T>) : fn();
}
/** 讀得到的小記號：上次是不是會員（只用來決定先畫哪一種外框，不是登入憑證）。 */
export const wasMember = (): boolean => /(?:^|;\s*)hg_in=1/.test(document.cookie);
/** 整頁離開去登入。 */
export const goAway = (url: string): void => window.location.assign(url);
export const herePath = (): string => window.location.pathname + window.location.search;
