/**
 * 離線程式「關掉」的版本：離線程式萬一有錯時用（部署加 --no-sw，手機下一次打開就會換成這一支）。
 * 網頁一律直接跟伺服器拿，存的整頁和程式檔清掉；推播照常。不可以取消登記，取消了手機就收不到通知。
 * 會員自己存到手機的聲音、講義是 App 管的，不動。
 */
import { FILES, NEXT, PAGES } from "./names.ts";
import "./push.ts";

declare const self: ServiceWorkerGlobalScope;

self.addEventListener("install", () => void self.skipWaiting());
self.addEventListener("activate", (e) =>
  e.waitUntil(Promise.all([...[NEXT, PAGES, FILES].map((k) => caches.delete(k)), self.registration.navigationPreload?.disable().catch(() => undefined)])),
);
