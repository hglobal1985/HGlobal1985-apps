import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

/** 手機通知的背景程式（public/sw.js）：真的跑一次，檢查什麼時候跳系統通知、什麼時候交給畫面。規則見 docs/rules/notices.md「手機通知」。 */
const file = (app: string) => readFileSync(new URL(`../../${app}/public/sw.js`, import.meta.url), "utf8");
const ANDROID = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6 Mobile/15E148 Safari/604.1";

type Shown = { title: string; body?: string; tag?: string; renotify?: boolean; navigate?: string; data: { link: string; kind?: string }; closed?: boolean; close: () => void };
/** page＝目前開著的畫面：ack 回答「收到了」；null＝沒開。 */
function boot(ua: string, page: { focused: boolean; ack: boolean; url?: string } | null) {
  const on: Record<string, (e: unknown) => void> = {};
  const shown: Shown[] = [];
  const posted: { type: string; shown?: boolean; link?: string }[] = [];
  const calls = { opened: [] as string[], navigated: [] as string[], badge: -1, renewed: null as unknown };
  const client = page && {
    url: page.url ?? "https://learn.test/courses",
    visibilityState: "visible",
    focused: page.focused,
    postMessage: (m: { type: string }, ports?: { answer: (v: unknown) => void }[]) => {
      posted.push(m);
      if (page.ack) ports?.[0]?.answer(true);
    },
    focus: async () => client,
    navigate: async (u: string) => void calls.navigated.push(u),
  };
  class Channel {
    port1: { onmessage: ((e: { data: unknown }) => void) | null } = { onmessage: null };
    port2 = { answer: (v: unknown) => void queueMicrotask(() => this.port1.onmessage?.({ data: v })) };
  }
  const nav = { userAgent: ua, setAppBadge: async (n: number) => void (calls.badge = n), clearAppBadge: async () => void (calls.badge = 0) };
  const self = {
    addEventListener: (k: string, f: (e: unknown) => void) => void (on[k] = f),
    skipWaiting: () => undefined,
    location: { origin: "https://learn.test" },
    navigator: nav,
    clients: { claim: async () => undefined, matchAll: async () => (client ? [client] : []), openWindow: async (u: string) => void calls.opened.push(u) },
    registration: {
      showNotification: async (title: string, o: Omit<Shown, "title" | "close">) => {
        const n: Shown = { title, ...o, close: () => void (n.closed = true) };
        if (o.tag) for (const x of shown) if (x.tag === o.tag) x.closed = true;
        shown.push(n);
      },
      getNotifications: async () => shown.filter((x) => !x.closed),
      pushManager: { getSubscription: async () => null, subscribe: async () => ({ endpoint: "https://p/new", toJSON: () => ({ endpoint: "https://p/new" }) }) },
    },
  };
  vm.runInNewContext(file("mobile"), { self, navigator: nav, URL, MessageChannel: Channel, Date, setTimeout: (f: () => void) => setTimeout(f, 5), clearTimeout, Promise, fetch: async (u: string, i: { body: string }) => void (calls.renewed = [u, JSON.parse(i.body)]) });
  const fire = async (k: string, e: object) => {
    let p: Promise<unknown> = Promise.resolve();
    on[k]!({ ...e, waitUntil: (x: Promise<unknown>) => void (p = x) });
    await p;
  };
  const push = (m: object) => fire("push", { data: { json: () => m } });
  return { fire, push, shown, posted, calls };
}
const chat = (n: number) => ({ title: "小明", body: `第${n}句`, link: "/chat/3", kind: "chat", id: `c-3-${n}`, unread: n });

test("兩個 App 的背景程式同一份，只有名字和網址不同", () => {
  const strip = (s: string) => s.replace(/^\/\* 寰宇.*\n/, "").replace(/^const APP = .*\n/m, "");
  assert.equal(strip(file("mobile")), strip(file("homework-app")));
});

test("App 沒開：一定跳系統通知，圖示數字更新；內容壞掉也照樣跳", async () => {
  const w = boot(ANDROID, null);
  await w.push(chat(1));
  await w.fire("push", { data: { json: () => { throw Error("bad"); } } });
  assert.deepEqual(w.shown.map((x) => x.title), ["小明", "寰宇行動大學"]);
  assert.equal(w.calls.badge, 1);
});

test("安卓：同一個聊天室疊成一張、每則都再響；站內通知各自一張", async () => {
  const w = boot(ANDROID, null);
  await w.push(chat(1));
  await w.push(chat(2));
  await w.push({ title: "課程已開通", body: "", link: "/orders/1", kind: "notice", id: "n-1" });
  await w.push({ title: "課程已開通", body: "", link: "/orders/1", kind: "notice", id: "n-2" });
  assert.deepEqual(w.shown.filter((x) => !x.closed).map((x) => x.tag), ["/chat/3", "n-1", "n-2"]);
  assert.ok(w.shown.every((x) => x.renotify));
});

test("iPhone：每則不同編號才會再跳出來，同一個聊天室的舊通知收掉；新寫法（沒有 data）也讀得到", async () => {
  const w = boot(IPHONE, null);
  await w.push(chat(1));
  await w.push(chat(2));
  assert.deepEqual(w.shown.map((x) => x.tag), ["c-3-1", "c-3-2"]);
  assert.deepEqual(w.shown.filter((x) => !x.closed).map((x) => x.body), ["第2句"]);
  await w.fire("push", { data: null, notification: { title: "課程已開通", body: "點我查看", data: { link: "/orders/1", kind: "notice", id: "n-9" } } });
  const last = w.shown.at(-1)!;
  assert.deepEqual([last.title, last.body, last.data.link, last.navigate], ["課程已開通", "點我查看", "/orders/1", "https://learn.test/orders/1"]);
});

test("App 正開著：安卓與電腦交給畫面顯示、不重複跳；畫面沒回應就自己跳；測試通知一定跳；iPhone 一定跳", async () => {
  const a = boot(ANDROID, { focused: true, ack: true });
  await a.push(chat(1));
  assert.deepEqual([a.shown.length, a.posted.length], [0, 1]);
  await a.push({ title: "測試通知", body: "", link: "/x", kind: "test", id: "t" });
  assert.equal(a.shown.length, 1);
  const b = boot(ANDROID, { focused: true, ack: false });
  await b.push(chat(1));
  assert.equal(b.shown.length, 1, "畫面卡住也不會漏");
  const c = boot(ANDROID, { focused: false, ack: true });
  await c.push(chat(1));
  assert.equal(c.shown.length, 1, "視窗沒有在最前面");
  const d = boot(IPHONE, { focused: true, ack: true });
  await d.push(chat(1));
  assert.deepEqual([d.shown.length, d.posted.at(-1)?.shown], [1, true]);
});

test("點通知：畫面自己換頁；沒回應就整頁打開；App 沒開就開新視窗", async () => {
  const click = { notification: { close: () => undefined, data: { link: "/chat/3" } } };
  const a = boot(ANDROID, { focused: true, ack: true });
  await a.fire("notificationclick", click);
  assert.deepEqual([{ ...a.posted.at(-1) }, a.calls.navigated.length], [{ type: "open", link: "/chat/3" }, 0]);
  const b = boot(ANDROID, { focused: true, ack: false });
  await b.fire("notificationclick", click);
  assert.deepEqual(b.calls.navigated, ["https://learn.test/chat/3"]);
  const c = boot(ANDROID, null);
  await c.fire("notificationclick", click);
  assert.deepEqual(c.calls.opened, ["https://learn.test/chat/3"]);
});

test("手機自己換掉推播登記：馬上把新的交給伺服器", async () => {
  const w = boot(ANDROID, null);
  await w.fire("pushsubscriptionchange", { oldSubscription: { endpoint: "https://p/old", options: { applicationServerKey: "k" } }, newSubscription: null });
  assert.deepEqual(w.calls.renewed, ["/api/v2/push/renew", { old: "https://p/old", sub: { endpoint: "https://p/new" } }]);
});
