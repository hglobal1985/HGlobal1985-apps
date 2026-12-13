import { useEffect, useRef, useSyncExternalStore, type ElementRef, type RefObject } from "react";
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

/**
 * 浮動鈕組上方的「跳轉」鈕登記處（杜杜龍 2026-12-10）：例如課程頁的留言板登記「留言」，
 * 回到頁首／往下鈕（ui/scroll-top.tsx）的正上方就多一顆同樣樣式的圓鈕，按了跳到留言板。
 * 頁面拿掉（元件卸載）時自動取消；同時有好幾個登記時用最後登記的那一個。
 * anchorId（杜杜龍 2026-12-10「留言鈕只出現在有留言板的頁面」）：網頁版上一頁、別的分頁還掛在背景時也有登記，
 * 所以浮動鈕只顯示「同一頁裡找得到 anchorId 這個元素」的跳轉鈕（ui/scroll-top.tsx 檢查）。
 */
export type FloatJump = { key: string; label: string; icon: string; onPress: () => void; anchorId?: string };
let jumps: FloatJump[] = [];
let jumpVer = 0;
const jumpListeners = new Set<() => void>();
const jumpBump = () => {
  jumpVer++;
  jumpListeners.forEach((l) => l());
};
/** 登記一顆跳轉鈕（傳 null＝這次不登記）。 */
export function useRegisterJump(jump: FloatJump | null): void {
  const key = jump?.key;
  const ref = useRef(jump);
  ref.current = jump;
  useEffect(() => {
    if (!jump) return;
    const item: FloatJump = { ...jump, onPress: () => ref.current?.onPress() };
    jumps = [...jumps, item];
    jumpBump();
    return () => {
      jumps = jumps.filter((j) => j !== item);
      jumpBump();
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}
/** 目前登記的全部跳轉鈕（後登記的在後面）。 */
export function useFloatJumps(): FloatJump[] {
  useSyncExternalStore(
    (l) => {
      jumpListeners.add(l);
      return () => jumpListeners.delete(l);
    },
    () => jumpVer,
    () => jumpVer,
  );
  return jumps;
}
/** 目前要顯示的跳轉鈕（沒有＝null）。 */
export function useFloatJump(): FloatJump | null {
  useSyncExternalStore(
    (l) => {
      jumpListeners.add(l);
      return () => jumpListeners.delete(l);
    },
    () => jumpVer,
    () => jumpVer,
  );
  return jumps[jumps.length - 1] ?? null;
}

/**
 * 「回到頁首／往下」浮動鈕組的登記處（杜杜龍 2026-12-13 永久：上下箭頭固定在右下角，＋往上移到它的正上方，全站一致）。
 * ScrollTopButton 掛上時登記自己的外框與按鈕顆數；＋按鈕（AddMaterialFab）看到這一頁有浮動鈕組就往上移，沒有就留在右下角。
 */
const floats = new Map<RefObject<FabNode | null>, number>();
let floatVer = 0;
const floatListeners = new Set<() => void>();
const floatBump = () => {
  floatVer++;
  floatListeners.forEach((l) => l());
};
/** 浮動鈕組呼叫：登記外框與目前顯示幾顆（例如上下鈕＋留言鈕＝2）；顆數變了會重新登記。 */
export function useRegisterFloat(ref: RefObject<FabNode | null>, count: number): void {
  useEffect(() => {
    floats.set(ref, count);
    floatBump();
    return () => {
      floats.delete(ref);
      floatBump();
    };
  }, [ref, count]);
}
/** 浮動鈕組有掛上、拿掉或顆數改變時會變的數字。 */
export function useFloatVersion(): number {
  return useSyncExternalStore(
    (l) => {
      floatListeners.add(l);
      return () => floatListeners.delete(l);
    },
    () => floatVer,
    () => floatVer,
  );
}
/** 目前畫面上看得到的浮動鈕組外框（網頁）；App 沒有外框可以量，回傳顆數；沒有就回 null。 */
export function visibleFloat(): DOMRect | number | null {
  if (Platform.OS !== "web") return floats.size ? Math.max(...floats.values()) : null;
  for (const r of floats.keys()) {
    const el = r.current as unknown as HTMLElement | null;
    if (!el || typeof el.getBoundingClientRect !== "function" || !el.getClientRects().length) continue;
    const box = el.getBoundingClientRect();
    if (box.width && box.height) return box;
  }
  return null;
}
