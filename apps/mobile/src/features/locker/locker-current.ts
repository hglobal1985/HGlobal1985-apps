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

/**
 * 從網址直接開某位會員的儲存櫃（/album/Line儲存櫃/會員/資料夾…）：先記下要從哪個資料夾開始、網址帶來的連結鑰匙，
 * 儲存櫃畫面（LockerBody）第一次顯示時取走（只用一次）。
 */
let start: { owner: string; folderId: string; linkToken?: string } | null = null;
export const setLockerStart = (v: typeof start): void => void (start = v);
export function takeLockerStart(owner: string): { folderId: string; linkToken?: string } | null {
  if (!start || start.owner !== owner) return null;
  const v = start;
  start = null;
  return v;
}
