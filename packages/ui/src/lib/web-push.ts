import { Platform } from "react-native";
import { isIos as isIosDevice } from "@/lib/install-app";
import { api } from "@/api/client";

/**
 * 手機推播通知（網頁版，杜杜龍 2026-11-17）：開啟＝向瀏覽器要通知權限 → 註冊 /sw.js → 用伺服器的公鑰訂閱 → 把訂閱交給伺服器。
 * 之後每有一則站內通知，伺服器就推到這個裝置（關掉 App 也收得到）。
 * iPhone／iPad：要先「加入主畫面」再從主畫面開啟（iOS 16.4 以上）才能收推播；一般 Safari 分頁不行。
 *
 * 2026-12-23 加「自動修復」（healPush）：手機會自己把登記弄丟（清快取、系統更新、太久沒用、換帳號），以前要使用者自己發現、
 * 自己關掉再打開；現在每次打開 App 都在背景檢查一次，壞了就自動重新登記，不用按任何東西。
 */
export type PushState = "unsupported" | "ios-needs-install" | "not-ready" | "denied" | "off" | "on";

// iPad Safari 的身分會寫成 Mac 電腦，用 install-app.ts 同一個判斷（含 iPad）。
const isIos = () => isIosDevice();
const isStandalone = () => typeof window !== "undefined" && (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true);
const supported = () => Platform.OS === "web" && typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** 這支裝置自己記的小紀錄（只記開關與時間，不放任何個人資料）；讀寫不到就當沒有。 */
const K = { off: "hg:push:off", on: "hg:push:on", healed: "hg:push:healed" };
const mem = {
  get: (k: string): string | null => {
    try {
      return window.localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string | null) => {
    try {
      if (v === null) window.localStorage.removeItem(k);
      else window.localStorage.setItem(k, v);
    } catch {
      /* 無痕模式等存不了：少了自動修復的紀錄，不影響收通知 */
    }
  },
};

const toKey = (b64: string): Uint8Array<ArrayBuffer> => {
  const t = b64.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(t + "===".slice((t.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};
const sameKey = (sub: PushSubscription, publicKey: string): boolean => {
  const k = sub.options?.applicationServerKey;
  if (!k) return true; // 這個瀏覽器不告訴我們用哪把金鑰：當成沒問題
  const a = new Uint8Array(k);
  const b = toKey(publicKey);
  return a.length === b.length && a.every((x, i) => x === b[i]);
};

async function registration(): Promise<ServiceWorkerRegistration> {
  return (await navigator.serviceWorker.getRegistration("/")) ?? navigator.serviceWorker.register("/sw.js", { scope: "/" });
}
const serverKey = async () => (await api<{ publicKey: string | null }>("GET", "/push/key")).publicKey;

/** 拿到一個「真的能用」的登記並交給伺服器。伺服器說這個登記早就失效，就丟掉換一個新的。 */
async function subscribeAndSend(publicKey: string): Promise<boolean> {
  const reg = await registration();
  await navigator.serviceWorker.ready;
  const fresh = () => reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(publicKey) });
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub, publicKey)) {
    await sub.unsubscribe().catch(() => false);
    sub = null;
  }
  sub ??= await fresh();
  const r = await api<{ dead?: boolean }>("POST", "/push/subscribe", sub.toJSON());
  if (r?.dead) {
    await sub.unsubscribe().catch(() => false);
    sub = await fresh();
    if ((await api<{ dead?: boolean }>("POST", "/push/subscribe", sub.toJSON()))?.dead) return false;
  }
  mem.set(K.on, "1");
  mem.set(K.off, null);
  return true;
}

/** 目前這個裝置的推播狀態。 */
export async function pushState(): Promise<PushState> {
  if (!supported()) return isIos() && !isStandalone() ? "ios-needs-install" : "unsupported";
  const publicKey = await serverKey();
  if (!publicKey) return "not-ready";
  if (Notification.permission === "denied") return "denied";
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  // 有登記但手機的通知權限不見了（被重設）：其實收不到，要當成沒開。
  if (!sub || Notification.permission !== "granted") return "off";
  // 換帳號登入或伺服器資料被清掉時，重新交給伺服器（同一個裝置不會重複）；失效的登記順便換新。
  await subscribeAndSend(publicKey).catch(() => undefined);
  return "on";
}

/** 開啟推播；回傳開啟後的狀態。 */
export async function enablePush(): Promise<PushState> {
  if (!supported()) return isIos() && !isStandalone() ? "ios-needs-install" : "unsupported";
  const publicKey = await serverKey();
  if (!publicKey) return "not-ready";
  const perm = await Notification.requestPermission();
  if (perm !== "granted") return perm === "denied" ? "denied" : "off";
  if (!(await subscribeAndSend(publicKey))) throw Error("這支裝置暫時登記不了通知，請重新啟動手機後再試一次");
  return "on";
}

/** 關閉這個裝置的推播（使用者自己關的：之後不會自動再打開，也不再詢問）。 */
export async function disablePush(): Promise<PushState> {
  if (!supported()) return "unsupported";
  mem.set(K.off, "1");
  mem.set(K.on, null);
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  if (sub) {
    await api("POST", "/push/unsubscribe", { endpoint: sub.endpoint }).catch(() => undefined);
    await sub.unsubscribe().catch(() => false);
  }
  return "off";
}

/** 使用者自己在這支裝置關掉過推播（就不要再自動問他要不要開）。 */
export const pushTurnedOff = (): boolean => Platform.OS === "web" && mem.get(K.off) === "1";

const HEAL_GAP = 12 * 3600_000;
let healing: Promise<PushHeal> | null = null;
export type PushHeal = /** 正常（或剛修好） */ "ok" | /** 本來有開，現在手機的權限或登記不見了，要使用者再按一次 */ "lost" | /** 不用處理：沒開、自己關掉的、這個瀏覽器不支援 */ "none";

/**
 * 打開 App、回到畫面時在背景檢查一次：本來有開通知、現在登記不見了或失效了，就自動重新登記；換了帳號就改登記成現在這個人。
 * who＝現在登入的會員；同一個人 12 小時內檢查過就不再做。任何失敗都不影響使用。
 */
export function healPush(who: string): Promise<PushHeal> {
  return (healing ??= heal(who).finally(() => {
    healing = null;
  }));
}
async function heal(who: string): Promise<PushHeal> {
  if (!supported() || mem.get(K.off) === "1") return "none";
  const was = mem.get(K.on) === "1";
  if (Notification.permission !== "granted") return was && Notification.permission === "default" ? "lost" : "none";
  try {
    const reg = await registration();
    void reg.update().catch(() => undefined); // 背景程式有新版就換上
    const sub = await reg.pushManager.getSubscription();
    if (!sub && !was) return "lost"; // 權限開著、卻沒有登記，也不知道是不是自己關的：問一次，不擅自打開
    const id = sub ? await deviceIdOf(sub.endpoint) : "";
    const [w, i, at] = (mem.get(K.healed) ?? "").split("|");
    if (sub && w === (await deviceIdOf(who)) && i === id && Date.now() - Number(at) < HEAL_GAP) return "ok";
    const publicKey = await serverKey();
    if (!publicKey || !(await subscribeAndSend(publicKey))) return "none";
    const now = await reg.pushManager.getSubscription();
    mem.set(K.healed, `${await deviceIdOf(who)}|${now ? await deviceIdOf(now.endpoint) : ""}|${Date.now()}`);
    return "ok";
  } catch {
    return "none"; // 沒網路、手機暫時不給登記：下次打開再試
  }
}

/** 登出時：這支裝置不再收「剛剛那個人」的通知（手機的通知權限留著，下次登入自動接上）。最多等 2 秒，不擋登出。 */
export async function detachPush(): Promise<void> {
  if (!supported()) return;
  mem.set(K.healed, null);
  const run = (async () => {
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (!sub) return;
    if (mem.get(K.off) !== "1") mem.set(K.on, "1");
    await api("POST", "/push/unsubscribe", { endpoint: sub.endpoint });
  })().catch(() => undefined);
  await Promise.race([run, new Promise<void>((r) => setTimeout(r, 2000))]);
}

/** 裝置代號（和伺服器 push.ts 的 deviceId 同一個算法）：在「我的裝置」清單裡認出哪一支是現在這支。 */
async function deviceIdOf(text: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return [...h.slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export async function thisDeviceId(): Promise<string | null> {
  if (!supported()) return null;
  const reg = await navigator.serviceWorker.getRegistration("/").catch(() => undefined);
  const sub = await reg?.pushManager.getSubscription().catch(() => null);
  return sub ? deviceIdOf(sub.endpoint) : null;
}
