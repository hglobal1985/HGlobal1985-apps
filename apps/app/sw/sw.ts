/**
 * 離線程式：再打開時馬上有畫面、沒網路時用存好的、推播通知。
 * 規矩：新版上線安靜換新，不打斷正在看的人；登入憑證不存；換人登入或登出，個人的內容整個清掉。
 */
import { FILES, H, NEXT, PAGE_KEY, PAGES } from "./names.ts";
import { file, refill, take, used, video } from "./next.ts";
import { page } from "./pages.ts";
import "./push.ts";
import { APPLE, forget } from "./store.ts";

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
  void self.skipWaiting();
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    (async () => {
      const mine = [NEXT, PAGES, FILES];
      for (const k of await caches.keys()) if (!mine.includes(k)) await caches.delete(k);
      await self.registration.navigationPreload?.enable().catch(() => undefined);
      // 不搶已經打開的頁（clients.claim）：它正在播的影片前半段是直接跟伺服器拿的，中途換手會播不下去。
    })(),
  );
});

/** 檔名帶內容編號的檔：程式、樣式、圖示。 */
const HASHED = /^\/(_hg|_expo|assets)\/.*[0-9a-f]{16,}/;
/** 登入、登出、換帳號會經過的網址。 */
const LOGIN = /^\/(api\/v3\/session\/(start|callback|upgrade|end)|auth\/)/;
/** 短影音首頁；主畫面圖示的網址後面永遠帶著第一次的通行證。 */
const isFront = (u: URL): boolean => u.pathname === "/" && (!u.search || /^\?t=[\w-]{43}$/.test(u.search));

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const u = new URL(req.url);
  if (u.origin !== self.location.origin) return;
  if (LOGIN.test(u.pathname)) return e.waitUntil(forget());
  if (req.method !== "GET") return;
  if (req.mode === "navigate") return e.respondWith(isFront(u) ? front(e, !!u.search) : page(e));
  if (HASHED.test(u.pathname)) return e.respondWith(file(req));
  if (req.destination === "video" && !APPLE) return e.respondWith(video(req));
});
async function front(e: FetchEvent, icon: boolean): Promise<Response> {
  const had = await take().catch(() => null);
  // 從圖示第一次打開、存的還是訪客的頁：讓伺服器用通行證登入。
  if (!had || (icon && had.headers.get(H.who) === "-")) return page(e);
  e.waitUntil(Promise.all([Promise.resolve(e.preloadResponse).catch(() => undefined), used(had.clone())]));
  return had;
}

/** 畫面說的話：閒下來了、離開了（看了幾支）、存好的那一頁拿去用了、現在是誰、要登出了。 */
self.addEventListener("message", (e) => {
  const m = (e.data ?? {}) as { hg?: "idle" | "bye" | "took" | "who" | "out"; id?: string | null; seen?: number };
  if (m.hg === "idle") e.waitUntil(refill());
  else if (m.hg === "bye") e.waitUntil(refill((m.seen ?? 0) >= 3));
  else if (m.hg === "out") e.waitUntil(forget());
  else if (m.hg === "took")
    e.waitUntil(
      caches
        .match(PAGE_KEY, { cacheName: NEXT })
        .then(used)
        .then(() => refill()),
    );
  else if (m.hg === "who")
    e.waitUntil(
      (async () => {
        const had = await (await caches.open(NEXT)).match(PAGE_KEY);
        if (had && had.headers.get(H.who) !== (m.id ?? "-")) await forget().then(() => refill());
      })(),
    );
});
