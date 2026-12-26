/**
 * 手機通知和畫面的溝通（離線程式 apps/app/sw/push.ts 送過來的）：
 *  ・App 正開著：由畫面上方的提醒顯示，回「收到了」，手機就不再另外跳一張。
 *  ・點了通知：請畫面自己換頁，不用整個重新載入。
 */
import { heard, say } from "./banner.tsx";
import type { PushIn } from "./push-in.ts";

export type { PushIn } from "./push-in.ts";
type Msg = { title: string; body: string; link: string; kind: string; id: string };
export function listenPush({ open, fresh, nowRoom }: PushIn): () => void {
  const sw = navigator.serviceWorker as ServiceWorkerContainer | undefined;
  if (!sw) return () => undefined;
  const on = (e: MessageEvent<{ type?: string; msg?: Msg; link?: string; shown?: boolean } | null>) => {
    const d = e.data;
    if (d?.type === "open" && d.link) {
      e.ports[0]?.postMessage(true);
      open(d.link);
    } else if (d?.type === "push" && d.msg) {
      const { id, title, body, link, kind } = d.msg;
      fresh();
      if (d.shown) return heard(id);
      // 全螢幕看影片時不擋畫面：不回答，手機就會自己跳通知。
      if (busyScreen()) return;
      e.ports[0]?.postMessage(true);
      const room = nowRoom();
      if (kind === "chat" && room && link === `/chat/${room}`) return;
      say({ key: id || `${link}#${Date.now()}`, title, text: body, link });
    }
  };
  sw.addEventListener("message", on);
  sw.startMessages();
  return () => sw.removeEventListener("message", on);
}
export const busyScreen = (): boolean => !!document.fullscreenElement;
/** 對方收回了、或已經打開那一頁了：手機上那一張通知也收掉。 */
export function closePush(idOrLink: string): void {
  void (navigator.serviceWorker as ServiceWorkerContainer | undefined)?.getRegistration().then(async (r) => {
    for (const n of (await r?.getNotifications()) ?? []) {
      const d = n.data as { id?: string; link?: string } | null;
      if (d && (d.id === idOrLink || d.link === idOrLink)) n.close();
    }
  }, () => undefined);
}
