import type { HostInstance } from "react-native";

/** 這一塊所在的那一頁（或面板）一個畫面放不放得下。手機 App 還沒有，先當作放得下。 */
export const overflows = (_el: HostInstance | null): boolean => false;
