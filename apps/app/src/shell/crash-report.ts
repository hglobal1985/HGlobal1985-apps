/** 沒有人接住的錯誤（手機 App 版）。 */
import { reportCrash } from "@kit/data";

export const reloadIfStale = (_e: unknown): boolean => false;
export const tryAgain = (_e: unknown, redraw: () => unknown): void => void redraw();
type Handler = (e: unknown, fatal?: boolean) => void;
export function installCrashReport(): void {
  const g = globalThis as { ErrorUtils?: { getGlobalHandler(): Handler; setGlobalHandler(fn: Handler): void } };
  const before = g.ErrorUtils?.getGlobalHandler();
  g.ErrorUtils?.setGlobalHandler((e, fatal) => {
    reportCrash(e, "app");
    before?.(e, fatal);
  });
}
