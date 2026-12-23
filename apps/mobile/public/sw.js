/* 寰宇行動大學：手機推播通知（Web Push）的背景接收程式。只處理推播與點通知，不快取任何網頁內容。 */
/* 行動大學與繳作業系統同一份：只有下面 APP 這一段不同（apps/mobile/tests/push-sw.test.ts 會檢查）。 */
/* global self, URL, clients, navigator, MessageChannel, setTimeout, clearTimeout, fetch */
const APP = { title: "寰宇行動大學", api: "/api/v2", icon: "/icon-192.png?v=2" };
/* ---- 以下兩個 App 完全相同 ---- */
/* 規則見 docs/rules/notices.md「手機通知」（杜杜龍 2026-12-23 重做）。 */

// 蘋果的裝置（iPhone、iPad、Mac 的 Safari）：每收到一則推播「一定」要跳出通知，沒跳滿三次系統就會取消通知權限。
const APPLE = /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Edg|Android/.test(navigator.userAgent);

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

/** 讀出這一則的內容。iPhone iOS 18.4 起的新寫法沒有 event.data，內容在 event.notification。 */
function read(event) {
  const m = { title: APP.title, body: "你有一則新通知", link: "/notices", kind: "notice", id: "", at: Date.now() };
  try {
    if (event.data) Object.assign(m, event.data.json());
    else if (event.notification) Object.assign(m, { title: event.notification.title, body: event.notification.body }, event.notification.data || {});
  } catch {
    /* 內容格式不對就用預設文字 */
  }
  return m;
}

const windows = () => self.clients.matchAll({ type: "window", includeUncontrolled: true });

/** 交給開著的畫面處理，畫面有回答「收到了」才算數（畫面卡住、還沒載入好就回 false）。 */
function ask(client, message, ms) {
  return new Promise((done) => {
    const ch = new MessageChannel();
    const t = setTimeout(() => done(false), ms);
    ch.port1.onmessage = (e) => {
      clearTimeout(t);
      done(e.data === true);
    };
    try {
      client.postMessage(message, [ch.port2]);
    } catch {
      clearTimeout(t);
      done(false);
    }
  });
}

async function onPush(m) {
  const list = await windows().catch(() => []);
  const front = list.find((c) => c.visibilityState === "visible" && c.focused);
  if (typeof m.unread === "number" && self.navigator.setAppBadge) {
    await (m.unread > 0 ? self.navigator.setAppBadge(m.unread) : self.navigator.clearAppBadge()).catch(() => undefined);
  }
  // 正開著 App 在看：由畫面上方的橫幅顯示，不再另外跳一張系統通知（同一件事只提醒一次）。測試通知一定跳出來。
  if (front && !APPLE && m.kind !== "test" && (await ask(front, { type: "push", msg: m }, 700))) return;
  const opts = {
    body: m.body,
    icon: APP.icon,
    badge: "/badge-96.png",
    lang: "zh-Hant-TW",
    timestamp: m.at || Date.now(),
    data: { link: m.link, kind: m.kind, id: m.id },
  };
  if (APPLE) {
    // iPhone 遇到同一個 tag 會「安靜地」換掉舊的、不再跳出來：每則都給不同的 tag，同一個聊天室的舊通知另外收掉。
    opts.tag = m.id || `${m.link}#${opts.timestamp}`;
    opts.navigate = new URL(m.link, self.location.origin).href; // 點通知由系統直接打開這一頁（背景程式沒醒也有用）
    if (m.kind === "chat") {
      const old = await self.registration.getNotifications().catch(() => []);
      for (const n of old) if (n.data && n.data.kind === "chat" && n.data.link === m.link) n.close();
    }
  } else {
    // 同一個聊天室疊成一張、但每則都再響一次；站內通知每則各自一張，不會互相蓋掉。
    opts.tag = m.kind === "chat" ? m.link : m.id || `${m.link}#${opts.timestamp}`;
    opts.renotify = true;
  }
  await self.registration.showNotification(m.title, opts);
  if (front) front.postMessage({ type: "push", msg: m, shown: true }); // 蘋果：系統已經跳了，畫面只更新數字、不再跳橫幅
}

self.addEventListener("push", (event) => {
  const m = read(event);
  // 任何一步出錯都要跳得出來：退到最簡單的寫法再試一次。
  event.waitUntil(onPush(m).catch(() => self.registration.showNotification(m.title, { body: m.body, data: { link: m.link } })));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = (event.notification.data && event.notification.data.link) || "/notices";
  const url = new URL(link, self.location.origin).href;
  event.waitUntil(
    (async () => {
      const list = (await windows()).filter((c) => c.url.startsWith(self.location.origin));
      const c = list.find((x) => x.focused) || list.find((x) => x.visibilityState === "visible") || list[0];
      if (!c) return self.clients.openWindow(url);
      const w = (await c.focus().catch(() => null)) || c;
      // 先請畫面自己換頁（不用整個重新載入、影片不會斷）；畫面沒回應才整頁打開。
      if (await ask(w, { type: "open", link }, 1200)) return;
      await w.navigate(url).catch(() => self.clients.openWindow(url));
    })(),
  );
});

// 手機自己把推播登記換掉了：馬上把新的交給伺服器（不然從這一刻起就再也收不到，要等下次打開 App 才會修好）。
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      const old = event.oldSubscription;
      if (!old) return;
      let sub = event.newSubscription || (await self.registration.pushManager.getSubscription());
      if (!sub || sub.endpoint === old.endpoint) sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: old.options.applicationServerKey });
      await fetch(`${APP.api}/push/renew`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ old: old.endpoint, sub: sub.toJSON() }) });
    })().catch(() => undefined),
  );
});
