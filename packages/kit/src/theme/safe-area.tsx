/** 瀏海、底部橫條佔多高（手機 App 版）：套件量好了，直接用。網頁版是 safe-area.web.tsx。 */
import { useMemo, type ReactNode } from "react";
import { SafeAreaInsetsContext, SafeAreaProvider, useSafeAreaInsets, type EdgeInsets } from "react-native-safe-area-context";

export function SafeArea({ children }: { children: ReactNode }) {
  return <SafeAreaProvider>{children}</SafeAreaProvider>;
}
export function Insets({ children, ...change }: Partial<EdgeInsets> & { children: ReactNode }) {
  const outer = useSafeAreaInsets();
  const { top = outer.top, right = outer.right, bottom = outer.bottom, left = outer.left } = change;
  const value = useMemo(() => ({ top, right, bottom, left }), [top, right, bottom, left]);
  return <SafeAreaInsetsContext.Provider value={value}>{children}</SafeAreaInsetsContext.Provider>;
}
