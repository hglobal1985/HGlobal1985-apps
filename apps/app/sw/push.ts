/**
 * 手機推播：接收、點通知、登記被系統換掉。和舊網站（apps/mobile/public/sw.js）同一套做法，原樣搬過來。
 * 規則見 docs/old-rules/notices.md「手機通知」（杜杜龍 2026-12-23 重做）。
 */
import { HQ_NAME } from "../../../packages/shared/src/chat.ts";
import { APPLE } from "./store.ts";

declare const self: ServiceWorkerGlobalScope;
const APP = { title: "寰宇行動大學", api: "/api/v3", icon: "/icon-192.png?v=2", inbox: "/chat?tab=notices" };
type Msg = { title: string; body: string; link: string; kind: string; id: string; at: number; unread?: number };
type Badge = { setAppBadge?(n: number): Promise<void>; clearAppBadge(): Promise<void> };

/** 讀出這一則的內容。iPhone iOS 18.4 起的新寫法沒有 event.data，內容在 event.notification。 */
function read(event: PushEvent): Msg {
  const m: Msg = { title: APP.title, body: "你有一則新通知", link: APP.inbox, kind: "notice", id: "", at: Date.now() };
  const note = (event as { notification?: Notification }).notification;
  try {
    if (event.data) Object.assign(m, event.data.json());
    else if (note) Object.assign(m, { title: note.title, body: note.body }, note.data || {});
  } catch {
    /* 內容格式不對就用預設文字 */
  }
  return m;
}
/** 寰宇總部寫來的：用總部的官方標誌，其他用 App 的圖示（蘋果一律顯示 App 的圖示，改不了）。 */
const iconOf = (m: Msg): string => (m.kind === "chat" && m.title === HQ_NAME ? "/chat/hq-push.png" : APP.icon);
const windows = () => self.clients.matchAll({ type: "window", includeUncontrolled: true });

/** 交給開著的畫面處理，畫面有回答「收到了」才算數（畫面卡住、還沒載入好就回 false）。 */
function ask(client: WindowClient, message: object, ms: number): Promise<boolean> {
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

/** 對方收回了：那一張還掛在通知欄，就安靜地換成「已收回訊息」；已經被新的一則蓋掉、或早就滑掉了，什麼都不用做。 */
async function unsend(m: Msg): Promise<void> {
  const shown = (await self.registration.getNotifications().catch(() => [])).find((n) => n.data && n.data.id === m.id);
  if (shown) await self.registration.showNotification(shown.title, { body: m.body, icon: shown.icon || APP.icon, badge: "/badge-96.png", tag: shown.tag, silent: true, data: shown.data });
}

async function onPush(m: Msg): Promise<void> {
  if (m.kind === "unsend") return unsend(m);
  const list = await windows().catch(() => []);
  const front = list.find((c) => c.visibilityState === "visible" && c.focused);
  const badge = navigator as unknown as Badge;
  if (typeof m.unread === "number" && badge.setAppBadge) await (m.unread > 0 ? badge.setAppBadge(m.unread) : badge.clearAppBadge()).catch(() => undefined);
  // 正開著 App 在看：由畫面上方的橫幅顯示，不再另外跳一張系統通知（同一件事只提醒一次）。測試通知一定跳出來。
  if (front && !APPLE && m.kind !== "test" && (await ask(front, { type: "push", msg: m }, 700))) return;
  const opts: NotificationOptions & Record<string, unknown> = { body: m.body, icon: iconOf(m), badge: "/badge-96.png", lang: "zh-Hant-TW", timestamp: m.at || Date.now(), data: { link: m.link, kind: m.kind, id: m.id } };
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
  const link = (event.notification.data && event.notification.data.link) || APP.inbox;
  const url = new URL(link, self.location.origin).href;
  event.waitUntil(
    (async () => {
      const list = (await windows()).filter((c) => c.url.startsWith(self.location.origin));
      const c = list.find((x) => x.focused) || list.find((x) => x.visibilityState === "visible") || list[0];
      if (!c) return void (await self.clients.openWindow(url));
      const w = (await c.focus().catch(() => null)) || c;
      // 先請畫面自己換頁（不用整個重新載入、影片不會斷）；畫面沒回應才整頁打開。
      if (await ask(w, { type: "open", link }, 1200)) return;
      await w.navigate(url).catch(() => self.clients.openWindow(url));
    })(),
  );
});

// 手機自己把推播登記換掉了：馬上把新的交給伺服器（不然從這一刻起就再也收不到，要等下次打開 App 才會修好）。
self.addEventListener("pushsubscriptionchange", (e) => {
  const event = e as ExtendableEvent & { oldSubscription?: PushSubscription | null; newSubscription?: PushSubscription | null };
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
