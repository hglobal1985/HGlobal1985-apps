import { useSyncExternalStore } from "react";

/**
 * 離開短影音後要不要繼續在背景播聲音（杜杜龍 2026-12-22，取代同日「有聲音離開＝背景繼續播」）：
 * 預設關（離開就暫停影片與聲音）；每個人可在 設定 › 短影音播放 自己打開。記在這台裝置，按了就生效。
 */
const KEY = "hg_reels_bg_audio";
const listeners = new Set<() => void>();
function get(): boolean {
  try {
    return globalThis.localStorage?.getItem(KEY) === "1";
  } catch {
    return false;
  }
}
export function setReelBgAudio(on: boolean) {
  try {
    if (on) globalThis.localStorage?.setItem(KEY, "1");
    else globalThis.localStorage?.removeItem(KEY);
  } catch {
    /* 存不了就只在這次有效 */
  }
  listeners.forEach((l) => l());
}
export function useReelBgAudio(): boolean {
  return useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), get, () => false);
}
