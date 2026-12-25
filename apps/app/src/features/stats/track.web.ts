/**
 * 悄悄記下「打開網站」「停在哪一頁」，後台的全站統計、常用的後台頁用。
 *   seen("album");        // 別區也可以自己記一筆：用了哪個功能；第二個參數是哪一個（編號）
 * 停在一頁超過一秒才算；存著一起送，離開畫面時把剩下的送完。送不出去就算了，不影響使用。
 */
import { api, peek } from "@kit/data";
import { kv } from "@kit/store";
import type { At } from "@shared/boot.ts";
import { atUrl } from "@shared/routes.ts";
import { type Source, sourceOf } from "@shared/stats.ts";
import { pageOf } from "./page-of.ts";

/** 「這個瀏覽器登入過超級管理員」：之後登出、換帳號都不算進統計。舊網站的記號也認。 */
const MINE = "hg:mine";
const OLD_MINE = "learn.usage.owner";
export const markMine = (): void => kv.set(MINE, "1");

/** 裝置特徵：寫法照舊網站的（packages/shared/src/stats.ts 的 isFp），登記過的裝置才對得上。 */
export function deviceFp(): string {
  const ua = navigator.userAgent;
  const touch = (navigator.maxTouchPoints ?? 0) > 1;
  // iPad 的瀏覽器自稱 Mac，但它有觸控。
  const kind = /iPad/.test(ua) || (/Macintosh/.test(ua) && touch) ? "ios:tablet" : /iPhone|iPod/.test(ua) ? "ios:mobile" : /Android/.test(ua) ? (/Mobile/.test(ua) ? "android:mobile" : "android:tablet") : "other:desktop";
  const [a, b] = [Math.min(screen.width, screen.height), Math.max(screen.width, screen.height)].map(Math.round);
  return `${a}x${b}@${Math.round((window.devicePixelRatio || 1) * 100) / 100}:${kind}`;
}

const list = new Map<string, [page: string, id: string, n: number]>();
let open = false;
let src: Source = "";
let timer: ReturnType<typeof setTimeout> | null = null;
/** 隔多久送一次；打開網站那一次快一點。 */
const WAIT = 15_000;
const later = (ms: number): void => void (timer ??= setTimeout(send, ms));
function send(leaving = false): void {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!open && !list.size) return;
  const body = { fp: deviceFp(), src, open: open ? 1 : 0, mine: kv.get(MINE) || kv.get(OLD_MINE) === "1" ? 1 : 0, list: [...list.values()] };
  open = false;
  src = "";
  list.clear();
  void api("POST", "/track", body, { keepalive: leaving }).catch(() => undefined);
}
export function seen(page: string, id = ""): void {
  const had = list.get(`${page}:${id}`);
  list.set(`${page}:${id}`, [page, id, (had?.[2] ?? 0) + 1]);
  later(WAIT);
}

/** 離開多久再回來，算又打開一次。 */
const AWAY = 30 * 60_000;
let started = false;
export function startVisits(): void {
  if (started) return;
  started = true;
  open = true;
  src = sourceOf({ referrer: document.referrer, url: location.href, ua: navigator.userAgent, icon: matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true });
  later(2000);
  let left = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      left = Date.now();
      return send(true);
    }
    if (left && Date.now() - left > AWAY) {
      open = true;
      later(1000);
    }
  });
}
/** 換到這一頁了：停超過一秒才記。短網址要等伺服器說是哪一門課、哪個中心。回傳「不記了」（馬上又換頁時用）。 */
export function notePage(path: string): () => void {
  let left = 6;
  let t = setTimeout(look, 1200);
  function look() {
    const hit = pageOf(path, location.search, peek<At>(atUrl(path, location.search)));
    if (hit) seen(hit[0], hit[1]);
    else if (hit === null && left-- > 0) t = setTimeout(look, 1500);
  }
  return () => clearTimeout(t);
}
