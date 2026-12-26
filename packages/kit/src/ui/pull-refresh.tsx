/** 往下拉重新整理（手機 App 版：之後包 App 時改用系統的；現在先不顯示）。網頁版是 pull-refresh.web.tsx。 */
import type { RefObject } from "react";
import type { ScrollViewInstance } from "react-native";

export function PullRefresh(_: { onRefresh: () => Promise<unknown>; box: RefObject<ScrollViewInstance | null> }) {
  return null;
}
