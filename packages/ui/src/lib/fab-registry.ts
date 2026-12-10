import { useEffect, useSyncExternalStore, type ElementRef, type RefObject } from "react";
import { Platform, type View } from "react-native";

/**
 * 右下角「＋」按鈕（AddMaterialFab）的登記處（杜杜龍 2026-12-10）。
 * 「回到頁首」浮動鈕（ui/scroll-top.tsx）靠它知道這一頁有沒有顯示＋：
 * 有＝疊在＋的正上方；沒有（沒有權限看到＋）＝直接放在＋的位置。
 * ＋按鈕掛上／拿掉時自動登記，頁面不用各自處理。
 */
type FabNode = ElementRef<typeof View>;
const refs = new Set<RefObject<FabNode | null>>();
let version = 0;
const listeners = new Set<() => void>();

function bump() {
  version++;
  listeners.forEach((l) => l());
}

/** ＋按鈕呼叫：把自己的外框登記起來（拿掉時自動取消）。 */
export function useRegisterFab(ref: RefObject<FabNode | null>): void {
  useEffect(() => {
    refs.add(ref);
    bump();
    return () => {
      refs.delete(ref);
      bump();
    };
  }, [ref]);
}

/** ＋按鈕有掛上或拿掉時會變的數字（用來重新計算位置）。 */
export function useFabVersion(): number {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => version,
    () => version,
  );
}

/**
 * 目前畫面上看得到的＋按鈕外框位置（網頁）；沒有就回 null。
 * 別的分頁、堆疊底下的上一頁會被隱藏（display none、沒有外框），所以不會誤算到。
 * App（非網頁）沒有外框可以量，回傳 "some"＝有掛上任何一顆。
 */
export function visibleFab(): DOMRect | "some" | null {
  if (Platform.OS !== "web") return refs.size ? "some" : null;
  for (const r of refs) {
    const el = r.current as unknown as HTMLElement | null;
    if (!el || typeof el.getBoundingClientRect !== "function" || !el.getClientRects().length) continue;
    const box = el.getBoundingClientRect();
    if (box.width && box.height) return box;
  }
  return null;
}
