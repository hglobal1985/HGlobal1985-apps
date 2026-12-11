import { useSyncExternalStore } from "react";

/**
 * 目前畫面上打開的 Line儲存櫃（杜杜龍 2026-12-11）：右下角綠色＋（LockerAddFab，放在頁面最外層）要知道現在開的是誰的儲存櫃、
 * 哪個資料夾、這個人能不能編輯；按了＋的選項，由儲存櫃畫面（LockerBody）自己打開對應的面板。
 */
export type LockerCurrent = { owner: string; folderId: string; canEdit: boolean } | null;
export type LockerAction = "upload" | "link" | "folder";
let current: LockerCurrent = null;
const subs = new Set<() => void>();
export function setLockerCurrent(v: LockerCurrent): void {
  if (JSON.stringify(v) === JSON.stringify(current)) return;
  current = v;
  subs.forEach((f) => f());
}
const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f));
export const useLockerCurrent = (): LockerCurrent => useSyncExternalStore(subscribe, () => current, () => null);

const actionSubs = new Set<(a: LockerAction) => void>();
export const emitLockerAction = (a: LockerAction): void => actionSubs.forEach((f) => f(a));
export const onLockerAction = (f: (a: LockerAction) => void): (() => void) => (actionSubs.add(f), () => void actionSubs.delete(f));
