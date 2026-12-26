/** 有沒有網路、有沒有新版（網頁版）。有新版時不打斷正在看的人，換頁時才順便換。什麼時候去問看 later.web.ts。 */
import { useEffect, useRef, useSyncExternalStore } from "react";
import { refreshAll, showingOld, useApi } from "@kit/data";
import { layers, openWhole } from "@kit/layers";
import { serverVersion } from "@kit/session";
import type { PreviewInfo } from "@shared/ops.ts";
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
/** 換頁的時候順便換新版。正在播影片、聽聲音、開著面板、全螢幕時不換，不可以打斷人。 */
export function renewBy(href: string): boolean {
  if (!isNewer(serverVersion.get()) || !navigator.onLine || dock.get() || full.get().length || layers.size || Date.now() - tried < 120_000) return false;
  tried = Date.now();
  void dropPages().then(() => openWhole(href));
  return true;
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
