/** 瀏海、底部橫條佔多高（手機 App 版）：套件量好了，直接用。網頁版是 safe-area.web.tsx。 */
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { SafeAreaInsetsContext, SafeAreaProvider, useSafeAreaInsets, type EdgeInsets } from "react-native-safe-area-context";

const Device = createContext<EdgeInsets>({ top: 0, right: 0, bottom: 0, left: 0 });
/** 整台手機真正的瀏海、底部橫條（蓋滿整個畫面的面板用；說明看網頁版那一份）。 */
export const useDeviceInsets = (): EdgeInsets => useContext(Device);
const Keep = ({ children }: { children: ReactNode }) => <Device.Provider value={useSafeAreaInsets()}>{children}</Device.Provider>;
export function SafeArea({ children }: { children: ReactNode }) {
  return (
    <SafeAreaProvider>
      <Keep>{children}</Keep>
    </SafeAreaProvider>
  );
}
export function Insets({ children, ...change }: Partial<EdgeInsets> & { children: ReactNode }) {
  const outer = useSafeAreaInsets();
  const { top = outer.top, right = outer.right, bottom = outer.bottom, left = outer.left } = change;
  const value = useMemo(() => ({ top, right, bottom, left }), [top, right, bottom, left]);
  return <SafeAreaInsetsContext.Provider value={value}>{children}</SafeAreaInsetsContext.Provider>;
}
