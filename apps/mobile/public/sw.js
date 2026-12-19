/* 寰宇行動大學：手機推播通知（Web Push）的背景接收程式。只處理推播與點通知，不快取任何網頁內容。 */
/* global self, URL */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let msg = { title: "寰宇行動大學", body: "你有一則新通知", link: "/notices" };
  try {
    if (event.data) msg = Object.assign(msg, event.data.json());
  } catch {
    /* 內容格式不對就用預設文字 */
  }
  event.waitUntil(
    self.registration.showNotification(msg.title, {
      body: msg.body,
      icon: "/icon-192.png?v=2",
      badge: "/badge-96.png",
      tag: msg.link,
      // 同一個聊天室（同一個連結）的新訊息也要再跳出來、再響一次（杜杜龍 2026-12-19 回報電腦 Mac Chrome 不跳通知：
      // 以前同一個 tag 會「安靜地」取代舊通知，Mac 不會再跳出橫幅）。
      renotify: true,
      timestamp: Date.now(),
      data: { link: msg.link },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = (event.notification.data && event.notification.data.link) || "/notices";
  const url = new URL(link, self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url.startsWith(self.location.origin) && "focus" in c) {
          c.navigate(url).catch(() => undefined);
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
