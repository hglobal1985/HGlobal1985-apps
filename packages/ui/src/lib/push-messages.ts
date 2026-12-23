import { Platform } from "react-native";

/**
 * 手機通知的背景程式（public/sw.js）和開著的畫面怎麼講話（杜杜龍 2026-12-23）：
 * - 有新通知時：背景程式先問「畫面正開著嗎」，畫面回答收到了，就由畫面上方的橫幅顯示，不再另外跳系統通知。
 * - 點了系統通知：畫面自己換頁（不用整個重新載入）。
 * 畫面沒有回答（還沒載入好、卡住）時，背景程式會自己跳通知、自己打開網頁，所以這裡壞了也不會漏通知。
 */
export type PushedMsg = { title: string; body: string; link: string; kind: "chat" | "notice" | "test"; id: string; unread?: number };
export type PushHandlers = {
  /** shown＝系統通知已經跳了（蘋果的裝置規定一定要跳），畫面只更新數字。回傳 true＝畫面已經處理。 */
  push: (m: PushedMsg, shown: boolean) => boolean;
  /** 點了系統通知要去的頁面。回傳 true＝畫面自己換頁了。 */
  open: (link: string) => boolean;
};

const on = () => Platform.OS === "web" && typeof navigator !== "undefined" && "serviceWorker" in navigator;

export function listenPush(h: PushHandlers): () => void {
  if (!on()) return () => undefined;
  const got = (e: MessageEvent) => {
    const d = e.data as { type?: string; msg?: Partial<PushedMsg>; shown?: boolean; link?: string } | null;
    let ok = false;
    try {
      if (d?.type === "push" && d.msg) {
        const m = d.msg;
        ok = h.push({ title: String(m.title ?? ""), body: String(m.body ?? ""), link: String(m.link ?? "/notices"), kind: m.kind === "chat" || m.kind === "test" ? m.kind : "notice", id: String(m.id ?? ""), ...(typeof m.unread === "number" ? { unread: m.unread } : {}) }, !!d.shown);
      } else if (d?.type === "open" && typeof d.link === "string" && d.link.startsWith("/")) ok = h.open(d.link);
    } catch {
      ok = false;
    }
    e.ports[0]?.postMessage(ok);
  };
  navigator.serviceWorker.addEventListener("message", got);
  return () => navigator.serviceWorker.removeEventListener("message", got);
}

/** 收掉還掛在手機通知列上的通知（已經在 App 裡看到了，就不用再留著）。 */
export function closeShown(match: (n: { link: string; kind: string }) => boolean): void {
  if (!on()) return;
  void navigator.serviceWorker
    .getRegistration("/")
    .then((reg) => reg?.getNotifications())
    .then((list) => {
      for (const n of list ?? []) {
        const d = (n.data ?? {}) as { link?: string; kind?: string };
        if (match({ link: d.link ?? "", kind: d.kind ?? "notice" })) n.close();
      }
    })
    .catch(() => undefined);
}

/** 主畫面圖示上的紅點數字（iPhone 主畫面 App、電腦安裝版支援；安卓由系統自己依通知顯示）。 */
export function setIconBadge(n: number): void {
  if (Platform.OS !== "web" || typeof navigator === "undefined") return;
  const nav = navigator as { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  if (!nav.setAppBadge) return;
  void (n > 0 ? nav.setAppBadge(n) : nav.clearAppBadge?.())?.catch(() => undefined);
}
