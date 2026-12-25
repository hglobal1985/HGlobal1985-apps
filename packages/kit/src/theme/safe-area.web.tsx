/**
 * 瀏海、底部橫條佔多高（網頁版）。換頁程式自己帶的那一份永遠是 0，所以自己量、自己往下傳。
 * 轉向、加到主畫面後第一次打開，數字會變，要跟著重量。
 */
import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { SafeAreaInsetsContext, type EdgeInsets } from "react-native-safe-area-context";

let now: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const subs = new Set<() => void>();
let ruler: HTMLElement | null = null;
function measure(): void {
  if (!ruler) {
    ruler = document.createElement("div");
    ruler.style.cssText = "position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)";
    document.body.append(ruler);
  }
  const s = getComputedStyle(ruler);
  const n = (v: string) => parseFloat(v) || 0;
  const next = { top: n(s.paddingTop), right: n(s.paddingRight), bottom: n(s.paddingBottom), left: n(s.paddingLeft) };
  if (next.top === now.top && next.right === now.right && next.bottom === now.bottom && next.left === now.left) return;
  now = next;
  subs.forEach((fn) => fn());
}
function subscribe(fn: () => void): () => void {
  if (!subs.size) {
    measure();
    window.addEventListener("resize", measure);
    // iPhone 從主畫面打開時，前零點幾秒量到的是 0。
    setTimeout(measure, 400);
  }
  subs.add(fn);
  return () => {
    subs.delete(fn);
    if (!subs.size) window.removeEventListener("resize", measure);
  };
}
const Edges = createContext<EdgeInsets>(now);
/** 整台手機真正的瀏海、底部橫條。蓋滿整個畫面的東西（面板、放大看圖）用這一份：底下的分頁列也被蓋住了，不可以再多留一截。 */
export const useDeviceInsets = (): EdgeInsets => useSyncExternalStore(subscribe, () => now, () => now);

/** App 最外層包一次。 */
export function SafeArea({ children }: { children: ReactNode }) {
  const value = useDeviceInsets();
  return (
    <Edges.Provider value={value}>
      <SafeAreaInsetsContext.Provider value={value}>{children}</SafeAreaInsetsContext.Provider>
    </Edges.Provider>
  );
}
/** 裡面的畫面不用再留某一邊（例如底下已經有分頁列了）；也可以多留（底下浮著一條選單）。一層包一層時照裡面的算。 */
export function Insets({ children, ...change }: Partial<EdgeInsets> & { children: ReactNode }) {
  const outer = useContext(Edges);
  const { top = outer.top, right = outer.right, bottom = outer.bottom, left = outer.left } = change;
  const value = useMemo(() => ({ top, right, bottom, left }), [top, right, bottom, left]);
  return (
    <Edges.Provider value={value}>
      <SafeAreaInsetsContext.Provider value={value}>{children}</SafeAreaInsetsContext.Provider>
    </Edges.Provider>
  );
}
