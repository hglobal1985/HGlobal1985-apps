/** 換頁（手機 App 版）：用手機自己的換頁動畫和左滑返回。網頁版是 pages.web.tsx。 */
import { usePathname } from "expo-router";
import { Stack } from "expo-router/stack";
import { Tabs } from "expo-router/tabs";
import { useEffect } from "react";
import { tabOf } from "@shared/routes.ts";
import { PageCrash } from "./crash.tsx";
import { tabNow } from "./slots.ts";

export const PageStack = () => <Stack screenOptions={{ headerShown: false }} {...{ unstable_screenErrorBoundary: PageCrash }} />;
export function PageTabs() {
  const path = usePathname();
  useEffect(() => {
    const t = tabOf(path);
    if (t) tabNow.set(t);
  }, [path]);
  return <Tabs backBehavior="history" tabBar={() => null} screenOptions={{ headerShown: false, lazy: true }} />;
}
