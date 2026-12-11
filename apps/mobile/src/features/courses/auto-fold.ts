import { useCallback, useRef, useState, type ElementRef } from "react";
import { Platform, useWindowDimensions, View } from "react-native";

/** 底部選單（含安全區）大約的高度：判斷「一頁放不放得下」時要扣掉。 */
const BOTTOM_BAR = 72;

/**
 * 綠色標題列分組的「自動收起／展開」（杜杜龍 2026-12-09 永久，全站所有用綠色標題列 ListSection 分組的清單）：
 * - 點綠色標題列＝收起／展開這一組。
 * - 預設：整頁內容（清單上方的封面、標題…＋全部展開的清單）**一個畫面放得下＝全部展開；放不下＝全部收起**。
 * - 做法：第一次排版時先全部展開但先不顯示（只有一瞬間），量清單底部在畫面上的位置，超過畫面（扣掉底部選單）就全部收起，再顯示。
 * - `mustOpen(key)`＝一定要展開的組（從分享網址指定的區塊、要捲過去標金色的那一堂所在的組），不受預設影響。
 * - 使用者點過的組記住自己的狀態（只在這次停留這頁期間）。
 * 用法：`const fold = useAutoFold(mustOpen)`；外層 View 加 `ref={fold.ref} onLayout={fold.onLayout} style={fold.style}`；
 * 每組 `open={fold.isOpen(key)} onToggle={() => fold.toggle(key)}`。
 * `share`＝同一頁不同分頁共用展開狀態的名稱（見上方 SHARED）。
 * `init`＝從編輯模式切回來時，各組照編輯模式的展開／收起（杜杜龍 2026-12-10：編輯頁和展示頁切換時展開狀態要一致）。
 */
/**
 * 同一頁不同分頁（列表、附件…）裡的同一組，展開／收起要同步（杜杜龍 2026-12-11 永久，全站統一）：
 * 傳同一個 `share` 名稱的清單共用一份狀態（只在這次開著 App 期間記住）。新增任何「同一批區塊、不同分頁」的清單一律傳 share。
 */
const SHARED = new Map<string, Record<string, boolean>>();

export function useAutoFold(mustOpen?: (key: string) => boolean, init?: Record<string, boolean>, share?: string) {
  const { height } = useWindowDimensions();
  const ref = useRef<ElementRef<typeof View>>(null);
  const [allOpen, setAllOpen] = useState<boolean | null>(null);
  const store = share ? (SHARED.get(share) ?? SHARED.set(share, {}).get(share)!) : null;
  const [picked, setPicked] = useState<Record<string, boolean>>(() => ({ ...store, ...init }));
  const onLayout = useCallback(() => {
    if (allOpen !== null) return;
    const el = ref.current;
    if (!el) return setAllOpen(true);
    el.measureInWindow((_x: number, y: number, _w: number, h: number) => {
      const view = Platform.OS === "web" && typeof window !== "undefined" ? window.innerHeight : height;
      setAllOpen(y + h <= view - BOTTOM_BAR);
    });
  }, [allOpen, height]);
  const isOpen = (key: string) => {
    const v = picked[key] ?? (mustOpen?.(key) || allOpen !== false);
    if (store && allOpen !== null) store[key] = v; // 已決定的狀態記進共用狀態，切到別的分頁照這個展開
    return v;
  };
  const toggle = (key: string) => {
    const v = !isOpen(key);
    if (store) store[key] = v;
    setPicked((p) => ({ ...p, [key]: v }));
  };
  return { ref, onLayout, isOpen, toggle, style: allOpen === null ? { opacity: 0 } : null };
}
