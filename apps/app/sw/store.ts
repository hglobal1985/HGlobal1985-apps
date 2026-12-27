/** 離線程式用到的箱子，和「現在是誰」。換人登入或登出，有個人內容的箱子整個清掉。 */
import { H, isApple, NEXT, PAGE_KEY, PAGES, PERSONAL } from "./names.ts";

/** 蘋果的瀏覽器：影片的開頭不由離線程式給（它對分段很挑，寧可走網路）。iPhone 上不管哪一家（Edge 自稱 EdgiOS）裡面都是蘋果的。 */
export const APPLE = isApple(navigator.userAgent);
type Net = { saveData?: boolean; effectiveType?: string; downlink?: number };
/** 省流量模式不先抓；網路慢的只先抓封面，不跟正在看的影片搶。 */
export const net = (): "none" | "small" | "full" => {
  const n = (navigator as { connection?: Net }).connection;
  if (n?.saveData) return "none";
  return (n?.effectiveType && n.effectiveType !== "4g") || (n?.downlink ?? 9) < 4 ? "small" : "full";
};

declare const self: ServiceWorkerGlobalScope;
/**
 * 瀏覽器每次換頁會一邊叫醒這支程式、一邊先去問伺服器（才不會多等）。短影音已經有存好的整頁時，
 * 帶上 have，伺服器回一個空的就好，不跟影片搶網路（apps/learn/src/shell/headers.ts 的 hasNext）。
 */
export const tell = (have: boolean): Promise<unknown> => (self.registration.navigationPreload?.setHeaderValue(have ? "have" : "true") ?? Promise.resolve()).catch(() => undefined);

/** 每清一次加一：正在抓的那一批如果是清掉以前開始的，就不可以存進去。 */
let turn = 0;
export const now = () => turn;
/** 剛剛有人登入或登出：在重新存好之前，存的都不能用。 */
let dirty = false;
export const isDirty = () => dirty;
export const settled = () => void (dirty = false);
export async function forget(): Promise<void> {
  turn++;
  dirty = true;
  await Promise.all([...PERSONAL.map((k) => caches.delete(k)), tell(false)]);
}
/** 瀏覽器有給看的話，再核對一次登入的小記號：存的是會員的頁，現在卻沒有登入（或反過來）就不可以用。 */
export async function swapped(r: Response): Promise<boolean> {
  const jar = (self as unknown as { cookieStore?: { get(name: string): Promise<{ value: string } | null> } }).cookieStore;
  if (!jar) return false;
  const inside = await jar.get("hg_in").then((x) => x?.value === "1", () => null);
  return inside !== null && inside !== (r.headers.get(H.who) !== "-");
}
/** 丟掉手機裡存著、不該再用的整頁。短影音的箱子裡還有影片的開頭，那個和哪一版沒有關係，留著。 */
async function drop(bad: (h: Headers) => boolean): Promise<void> {
  for (const name of [NEXT, PAGES]) {
    const box = await caches.open(name);
    for (const k of name === NEXT ? [PAGE_KEY] : await box.keys()) {
      const had = await box.match(k);
      if (!had || !bad(had.headers)) continue;
      await box.delete(k);
      if (name === NEXT) await tell(false);
    }
  }
}
/** 沒有記是哪一版的：這支程式改版以前存的，都是舊版畫的。 */
export const dropUnmarked = (): Promise<void> => drop((h) => !h.get(H.ver));
let newest = "";
/**
 * 伺服器說了現在是哪一版、哪一款佈景：手機裡不一樣的頁全部丟掉，下次打開再拿新的。
 * 不丟的話，換了新版以後每一頁第一次打開都還是舊的（2026-12-27 耶誕佈景上線，杜杜龍連開兩次都看不到）。
 */
export async function onlyNew(r: Response): Promise<void> {
  const [ver, look] = [r.headers.get(H.ver), r.headers.get(H.look)];
  if (!ver || `${ver} ${look}` === newest) return;
  newest = `${ver} ${look}`;
  await drop((h) => h.get(H.ver) !== ver || (!!look && h.get(H.look) !== look));
}
/** 剛剛給出去的是存好的：跟那一頁說伺服器現在是哪一款佈景。換新了，它會自己馬上整頁換（stage/run/look.ts）。 */
export async function tellLook(id: string, r: Response): Promise<void> {
  const live = r.headers.get(H.look);
  // 網頁才剛要打開，有時候要等一下才找得到它。
  for (let i = 0; live && id && i < 10; i++) {
    const c = await self.clients.get(id);
    if (c) return c.postMessage({ hg: "look", live });
    await new Promise((ok) => setTimeout(ok, 100));
  }
}
/** 只有我們要的檔頭：登入憑證（Set-Cookie）不可以跟著存進來。 */
export function clean(r: Response, more: Record<string, string> = {}): Headers {
  const h = new Headers(more);
  for (const k of ["content-type", "content-security-policy", "referrer-policy", "permissions-policy", "x-content-type-options", "x-frame-options", H.ver, H.look]) {
    const v = r.headers.get(k);
    if (v) h.set(k, v);
  }
  return h;
}
export const isPage = (r: Response): boolean => r.ok && !r.redirected && r.headers.get("x-hg-page") === "1";
