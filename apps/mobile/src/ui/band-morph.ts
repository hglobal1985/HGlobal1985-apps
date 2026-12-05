import { useSyncExternalStore } from "react";

/**
 * 「封面縮小的漸變框」現在有沒有真的被畫出來（杜杜龍 2026-12-05）：全站同時只有一個迷你小視窗（優先權高的才畫），
 * 如果別的播放器已經佔著，封面這邊的漸變框就畫不出來——這時封面本體不可以先藏起來（否則封面直接消失、沒有縮小動畫），
 * 而是照常平順縮矮。MiniWindow 在有 morph 時回報，CollapseBand 讀取。
 */
let active = false;
const subs = new Set<() => void>();
export function setMorphActive(v: boolean) {
  if (v === active) return;
  active = v;
  subs.forEach((f) => f());
}
export const useMorphActive = (): boolean =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => void subs.delete(f)),
    () => active,
    () => false,
  );
