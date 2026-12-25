/** 有沒有網路、有沒有新版（網頁版）。新版只在「離開一陣子又回來」時問一次，不會一直去吵伺服器。 */
import { useSyncExternalStore } from "react";
import { api } from "@kit/data";
import { createStore } from "@kit/store";
import type { PreviewInfo } from "@shared/ops.ts";

const newer = createStore(false);
const ASK_EVERY = 10 * 60_000;
let asked = Date.now();
let on = false;
function watch(): void {
  if (on) return;
  on = true;
  document.addEventListener("visibilitychange", () => {
    const mine = window.__BOOT__?.sha;
    if (document.visibilityState !== "visible" || newer.get() || !mine || Date.now() - asked < ASK_EVERY) return;
    asked = Date.now();
    void api<{ sha: string }>("GET", "/version").then(
      (v) => v.sha && v.sha !== mine && newer.set(true),
      () => undefined,
    );
  });
}
const online = (fn: () => void) => {
  window.addEventListener("online", fn);
  window.addEventListener("offline", fn);
  return () => {
    window.removeEventListener("online", fn);
    window.removeEventListener("offline", fn);
  };
};
export const useOnline = (): boolean => useSyncExternalStore(online, () => navigator.onLine, () => true);
export function useNewVersion(): boolean {
  watch();
  return newer.use();
}
export const updateNow = (): void => window.location.reload();
/** 正在看預覽版（伺服器寫在第一批資料裡）。 */
export const preview = (): PreviewInfo | null => window.__BOOT__?.preview ?? null;
