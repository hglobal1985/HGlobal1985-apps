/** 有沒有網路、有沒有新版（網頁版）。有新版時不打斷正在看的人，換頁時才順便換。什麼時候去問看 later.web.ts。 */
import { useEffect, useRef, useSyncExternalStore } from "react";
import { refreshAll, showingOld, useApi } from "@kit/data";
import { layers, openWhole, pageHeld } from "@kit/layers";
import { serverLook, serverVersion } from "@kit/session";
import type { Boot } from "@shared/boot.ts";
import type { PreviewInfo } from "@shared/ops.ts";
import { JUST, lookChanged, onceFor } from "../../stage/run/look.ts";
import { dock, full } from "./slots.ts";

export const ASK_EVERY = 10 * 60_000;
const born = Date.now();
const mine = (): string => window.__BOOT__?.sha ?? "";
export const isNewer = (sha: string): boolean => !!sha && !!mine() && sha !== mine();
/** 手機裡存的整頁是舊版畫的，先丟掉再重新打開，才真的換得到新的。 */
export const dropPages = (): Promise<unknown> => import("../../stage/run/offline.ts").then((m) => m.dropPages()).catch(() => undefined);

/** 提示條只給打開很久的頁：剛打開的下一次換頁就會自己換新，不用吵他。 */
export const useNewVersion = (): boolean => isNewer(serverVersion.use()) && Date.now() - born > ASK_EVERY;
let tried = 0;
/** 正在播影片、聽聲音、開著面板、全螢幕、填到一半、還在上傳、沒有網路：整頁換掉會打斷他。 */
const busy = (): boolean => !navigator.onLine || !!dock.get() || full.get().length > 0 || layers.size > 0 || pageHeld();
/** 佈景換新了，這一頁還是舊的。 */
const newLook = (): boolean => lookChanged(serverLook.get() || undefined);
/** 換頁的時候順便換新版；忙的時候不換。look＝只有佈景換新才換（按「短影音」要一按就有畫面，平常的更新不可以讓它等）。 */
export function renewBy(href: string, look = false): boolean {
  if (!(newLook() || (!look && isNewer(serverVersion.get()))) || busy() || Date.now() - tried < 120_000) return false;
  tried = Date.now();
  void dropPages().then(() => openWhole(href));
  return true;
}
/**
 * 佈景換新了就不等他換頁：剛打開、或剛切回來的那幾秒，直接整頁換新，停在同一頁、同一個位置。
 * 正在看的那一支短影音不打斷（切回來要接著看），下一次換頁才換。back＝什麼時候切回來的（performance.now()）。
 */
export function renewLook(back = 0): void {
  const now = performance.now();
  const soon = now < JUST || (!!back && now - back < JUST && window.location.pathname !== "/");
  if (soon && !busy() && newLook() && onceFor(serverLook.get() || (document.documentElement.dataset.live ?? ""))) updateNow();
}
export const updateNow = (): void => void dropPages().then(() => window.location.reload());

const online = (fn: () => void) => {
  window.addEventListener("online", fn);
  window.addEventListener("offline", fn);
  return () => {
    window.removeEventListener("online", fn);
    window.removeEventListener("offline", fn);
  };
};
const useOnline = (): boolean => useSyncExternalStore(online, () => navigator.onLine, () => true);
/** 現在看到的是手機裡存的（沒有網路，或連不上）。每 20 秒試一次連不連得上，通了就把畫面上的換成新的。 */
export function useOffline(): boolean {
  const old = showingOld.use();
  const net = useOnline();
  useApi(old && net ? "/version" : null, { poll: 20, fresh: 0 });
  const before = useRef(old);
  useEffect(() => {
    if (before.current && !old) void refreshAll();
    before.current = old;
  }, [old]);
  return old || !net;
}
/** 正在看預覽版（伺服器寫在第一批資料裡）。 */
export const preview = (): PreviewInfo | null => window.__BOOT__?.preview ?? null;
/** 有還沒上線的預覽版等他看（只有超級管理員收得到）。 */
export const fresh = (): Boot["fresh"] => window.__BOOT__?.fresh;
