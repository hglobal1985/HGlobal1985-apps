/** 頁面的捲動區告訴裡面的東西「捲到哪了、離底還多遠」：長清單、回到最上面、快到底自動載入用。 */
import { createContext, useContext, useMemo, useRef, type RefObject } from "react";
import type { ScrollViewInstance } from "react-native";

type Listener = (y: number, left: number) => void;
export type ScrollBoxValue = { ref: RefObject<ScrollViewInstance | null>; tell: Listener; listen: (fn: Listener) => () => void };
export const ScrollBox = createContext<ScrollBoxValue | null>(null);
export const useScrollBoxValue = (): ScrollBoxValue | null => useContext(ScrollBox);

export function useScrollBox(outer?: RefObject<ScrollViewInstance | null>): ScrollBoxValue {
  const own = useRef<ScrollViewInstance | null>(null);
  const ref = outer ?? own;
  return useMemo(() => {
    const subs = new Set<Listener>();
    return {
      ref,
      tell: (y, left) => subs.forEach((fn) => fn(y, left)),
      listen: (fn) => {
        subs.add(fn);
        return () => void subs.delete(fn);
      },
    };
  }, [ref]);
}
