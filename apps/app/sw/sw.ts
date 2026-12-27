/**
 * 離線程式：再打開時馬上有畫面、沒網路時用存好的、推播通知。
 * 規矩：新版上線安靜換新，不打斷正在看的人；登入憑證不存；換人登入或登出，個人的內容整個清掉。
 */
import { FILES, H, HASHED, NEXT, PAGE_KEY, PERSONAL } from "./names.ts";
import { file, files, refill, take, tookOver, used, video } from "./next.ts";
import { homeGiven, others, page, RELOAD, shell } from "./pages.ts";
import "./push.ts";
import { APPLE, dropUnmarked, forget, onlyNew, tellLook } from "./store.ts";

declare const self: ServiceWorkerGlobalScope;
type Routes = { addRoutes?(r: object[]): Promise<void> };

self.addEventListener("install", (e) => {
  // 資料和圖片直接走網路，不用先叫醒這支程式（新的瀏覽器才有）。
  const go = (e as unknown as Routes).addRoutes?.([
    { condition: { urlPattern: "/api/v3/session/*" }, source: "fetch-event" },
    { condition: { urlPattern: "/api/v3/*", requestMethod: "GET" }, source: "network" },
    { condition: { requestDestination: "image" }, source: "network" },
  ]);
  if (go) e.waitUntil(go.catch(() => undefined));
  e.waitUntil(tookOver());
  void self.skipWaiting();
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    (async () => {
      const mine = [...PERSONAL, FILES];
      for (const k of await caches.keys()) if (!mine.includes(k)) await caches.delete(k);
      await dropUnmarked().catch(() => undefined);
      await self.registration.navigationPreload?.enable().catch(() => undefined);
      // 不搶已經打開的頁（clients.claim）：它正在播的影片前半段是直接跟伺服器拿的，中途換手會播不下去。
    })(),
  );
});

/** 登入、登出、換帳號、進出預覽版會經過的網址：存的整頁都不能再用。 */
const RESET = /^\/(api\/v3\/session\/(start|callback|upgrade|redeem|end)|auth\/|preview(\/|$))/;
/** 短影音首頁；主畫面圖示的網址後面永遠帶著第一次的通行證。 */
const isFront = (u: URL): boolean => u.pathname === "/" && (!u.search || /^\?t=[\w-]{43}$/.test(u.search));

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const u = new URL(req.url);
  if (u.origin !== self.location.origin) return;
  if (RESET.test(u.pathname)) return e.waitUntil(forget());
  if (req.method !== "GET") return;
  if (req.mode === "navigate") return e.respondWith(isFront(u) ? front(e, !!u.search) : page(e));
  if (HASHED.test(u.pathname)) return e.respondWith(file(req));
  if (req.destination === "video" && !APPLE) return e.respondWith(video(req, e.clientId));
});
async function front(e: FetchEvent, icon: boolean): Promise<Response> {
  const had = await take().catch(() => null);
  // 用過了還沒換新的，人自己按了重新整理：那一頁可能有問題，跟伺服器要。
  const again = had?.headers.get(H.used) && RELOAD.test(e.request.cache);
  // 從圖示第一次打開、存的還是訪客的頁：讓伺服器用通行證登入。
  if (!had || again || (icon && had.headers.get(H.who) === "-")) return page(e);
  // 先記好用過了，再看伺服器說的是不是同一版：反過來的話，剛丟掉的舊頁又被放回去。舊的丟好了，才叫那一頁換新。
  e.waitUntil(Promise.all([Promise.resolve(e.preloadResponse as Promise<Response | undefined>).catch(() => undefined), used(had.clone())]).then(([r]) => r && onlyNew(r).then(() => tellLook(e.resultingClientId, r))).catch(() => undefined));
  homeGiven();
  return had;
}
/** 閒下來時準備好的：下一次的短影音、打得開整個 App 的首頁。 */
const prepare = (force = false): Promise<unknown> => refill(force).then(shell).catch(() => undefined);

/** 畫面說的話：閒下來了、離開了（看了幾支）、存好的那一頁拿去用了、現在是誰、要登出了、用到了這些程式檔。 */
self.addEventListener("message", (e) => {
  const m = (e.data ?? {}) as { hg?: "idle" | "bye" | "took" | "who" | "out" | "files"; id?: string | null; seen?: number; list?: string[] };
  if (m.hg === "idle") e.waitUntil(prepare());
  else if (m.hg === "bye") e.waitUntil(prepare((m.seen ?? 0) >= 3));
  else if (m.hg === "out") e.waitUntil(forget());
  else if (m.hg === "files") e.waitUntil(files((m.list ?? []).filter((f) => HASHED.test(f))));
  else if (m.hg === "took")
    e.waitUntil(
      caches
        .match(PAGE_KEY, { cacheName: NEXT })
        .then(used)
        .then(() => refill()),
    );
  else if (m.hg === "who") e.waitUntil(others(m.id ?? "-").then((yes) => (yes ? forget().then(() => refill()) : undefined)));
});
