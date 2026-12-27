/**
 * 手機通知的登記（網頁版）：問手機要權限 → 用伺服器的公開金鑰登記 → 把登記交給伺服器。
 * iPhone、iPad 要先放到主畫面、從主畫面的圖示打開才行（iOS 16.4 以上）。
 * 手機會自己把登記弄丟（清快取、系統更新、太久沒用、換帳號），所以每次打開 App 都在背後檢查一次，壞了就自動重新登記（healPush）。
 * 規則見 docs/old-rules/notices.md「手機通知」。
 */
import { api } from "@kit/data";
import { fromHomeIcon } from "@kit/session/old";
import { kv } from "@kit/store";
import { isIos } from "@/shell/install/state";
import { inAppNow } from "../../../../../packages/server-shared/src/in-app-ua.ts";
import type { PushHeal, PushState } from "./push.ts";
import { markAsked } from "./push-again.ts";
import { browserOf, unblockSteps } from "./push-check.ts";

export { PUSH_SAY, type PushHeal, type PushState } from "./push.ts";
/** 名字沿用舊網站的，換到新網站時自己關掉過的人才不會又被打開。只記開關和時間，不放個人資料。 */
const K = { off: "hg:push:off", on: "hg:push:on", healed: "hg:push:healed" };
const HEAL_GAP = 12 * 3600_000;
const can = (): boolean => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const cannot = (): PushState => (isIos() && !fromHomeIcon() ? "ios-needs-install" : "unsupported");
const serverKey = async (): Promise<string | null> => (await api<{ key: string | null }>("GET", "/push/key")).key;

const toKey = (b64: string): Uint8Array<ArrayBuffer> => {
  const t = b64.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(t + "===".slice((t.length + 3) % 4)), (x) => x.charCodeAt(0));
};
function sameKey(sub: PushSubscription, key: string): boolean {
  const k = sub.options.applicationServerKey;
  if (!k) return true; // 這個瀏覽器不告訴我們用哪把金鑰：當成沒問題
  const [a, b] = [new Uint8Array(k), toKey(key)];
  return a.length === b.length && a.every((x, i) => x === b[i]);
}
const worker = async (): Promise<ServiceWorkerRegistration> => (await navigator.serviceWorker.getRegistration("/")) ?? navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
const subOf = async (): Promise<PushSubscription | null> => (await (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription()) ?? null;

/** 拿到一個真的能用的登記、交給伺服器。伺服器說這個早就作廢，就丟掉換一個新的。 */
async function send(key: string): Promise<boolean> {
  const reg = await worker();
  await navigator.serviceWorker.ready;
  const fresh = () => reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(key) });
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub, key)) {
    await sub.unsubscribe().catch(() => false);
    sub = null;
  }
  sub ??= await fresh();
  const give = async (s: PushSubscription) => !(await api<{ dead: boolean }>("POST", "/push/devices", s.toJSON())).dead;
  if (!(await give(sub))) {
    await sub.unsubscribe().catch(() => false);
    if (!(await give(await fresh()))) return false;
  }
  kv.set(K.on, "1");
  kv.del(K.off);
  return true;
}
/** 這一台現在的狀態。 */
export async function pushState(who: string): Promise<PushState> {
  if (!can()) return cannot();
  if (Notification.permission === "denied") return "denied";
  const sub = await subOf();
  // 有登記、但手機的權限不見了（被重設）：其實收不到，要當成沒開。
  if (sub && Notification.permission === "granted") {
    void healPush(who);
    return "on";
  }
  return (await serverKey()) ? "off" : "not-ready";
}
/** 打開。一定要在按下按鈕的那一刻叫，手機才會問要不要允許。 */
export async function enablePush(who: string): Promise<PushState> {
  if (!can()) return cannot();
  const ask = Notification.requestPermission();
  const key = await serverKey();
  const ok = await ask;
  if (ok !== "granted") return ok === "denied" ? "denied" : "off";
  if (!key) return "not-ready";
  if (!(await send(key))) throw new Error("這台裝置暫時登記不了通知，請重新開機後再試一次");
  await healed(who);
  return "on";
}
/** 自己關掉這一台：之後不會自動再打開，也不再問。 */
export async function disablePush(): Promise<PushState> {
  if (!can()) return "unsupported";
  markAsked();
  kv.set(K.off, "1");
  kv.del(K.on);
  const sub = await subOf();
  if (sub) {
    await api("POST", "/push/off", { endpoint: sub.endpoint }).catch(() => undefined);
    await sub.unsubscribe().catch(() => false);
  }
  return "off";
}
export const pushTurnedOff = (): boolean => kv.get(K.off) === "1";

let healing: Promise<PushHeal> | null = null;
/** 打開 App、回到畫面時在背後檢查一次；同一個人 12 小時內檢查過就不再做。失敗都不影響使用。lost＝本來有開、現在要他再按一次。 */
export const healPush = (who: string): Promise<PushHeal> => (healing ??= heal(who).finally(() => (healing = null)));
async function heal(who: string): Promise<PushHeal> {
  if (!can() || pushTurnedOff()) return "none";
  const was = kv.get(K.on) === "1";
  if (Notification.permission !== "granted") return was && Notification.permission === "default" ? "lost" : "none";
  try {
    const sub = await (await worker()).pushManager.getSubscription();
    if (!sub && !was) return "lost"; // 權限開著卻沒有登記，也不知道是不是自己關的：問一次，不擅自打開
    const [w, id, at] = (kv.get(K.healed) ?? "").split("|");
    if (sub && w === (await idOf(who)) && id === (await idOf(sub.endpoint)) && Date.now() - Number(at) < HEAL_GAP) return "ok";
    const key = await serverKey();
    if (!key || !(await send(key))) return "none";
    await healed(who);
    return "ok";
  } catch {
    return "none"; // 沒網路、手機暫時不給登記：下次打開再試
  }
}
async function healed(who: string): Promise<void> {
  const sub = await subOf();
  if (sub) kv.set(K.healed, `${await idOf(who)}|${await idOf(sub.endpoint)}|${Date.now()}`);
}
/** 登出了：這一台不再收剛剛那個人的通知。手機的權限留著，下次登入會自動接上。 */
export async function detachPush(): Promise<void> {
  if (!can()) return;
  kv.del(K.healed);
  const sub = await subOf().catch(() => null);
  if (!sub) return;
  if (!pushTurnedOff()) kv.set(K.on, "1");
  // 已經登出、不能再請伺服器拿掉；把登記作廢，伺服器下一次送的時候就知道這一台不在了。
  await sub.unsubscribe().catch(() => false);
}
/** 和伺服器 deviceId 同一個算法：在「收得到通知的裝置」裡認出哪一台是現在這一台。 */
async function idOf(text: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return [...h.slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export async function thisDevice(): Promise<string | null> {
  const sub = can() ? await subOf().catch(() => null) : null;
  return sub ? idOf(sub.endpoint) : null;
}
export function onBack(fn: () => void): () => void {
  const on = () => document.visibilityState === "visible" && fn();
  document.addEventListener("visibilitychange", on);
  return () => document.removeEventListener("visibilitychange", on);
}
/** 這一台是哪一種系統：教他檢查設定時只列用得到的。 */
export const pushOs = (): "ios" | "android" | "desk" => (isIos() ? "ios" : /Android/i.test(navigator.userAgent) ? "android" : "desk");
/** 被擋住的時候，這一台要去哪裡打開。 */
export const howToUnblock = (): string[] => unblockSteps(pushOs(), browserOf(navigator.userAgent, fromHomeIcon()));
/** 在 LINE、Facebook 這些 App 的內建瀏覽器裡面：開不了通知。 */
export const inOtherApp = (): boolean => !!inAppNow();
