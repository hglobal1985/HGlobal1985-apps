/**
 * 系列、品牌、中心、報名這種「一張大圖＋名稱」的頁首。手機：圖放滿整個寬度，下面是名稱那一塊和按鈕；平板、電腦：左圖右字。
 * 放在 Screen 裡的第一個。cover 自己決定畫什麼（通常是 <Cover ratio={useHeadRatio()} />）。名稱那一塊的樣子看 title-block.tsx。
 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { useLayout, useTheme } from "../theme/index.ts";
import { TitleBlock, type TitleBlockProps } from "./title-block.tsx";

export type PageHeadProps = TitleBlockProps & {
  cover: ReactNode;
  /** 名稱下面的按鈕排。 */
  children?: ReactNode;
};
/** 手機上矮一點，名稱和按鈕才不會被擠到第二個畫面。 */
export const useHeadRatio = (): number => (useLayout().large ? 16 / 9 : 2.05);
export function PageHead({ cover, children, ...head }: PageHeadProps) {
  const { sp } = useTheme();
  const { gutter, large } = useLayout();
  if (large)
    return (
      <View style={{ flexDirection: "row", gap: sp(24) }}>
        <View style={{ width: "42%", maxWidth: 460, borderRadius: 18, overflow: "hidden" }}>{cover}</View>
        <View style={{ flex: 1, minWidth: 0, gap: sp(12), justifyContent: "center" }}>
          <TitleBlock {...head} />
          {children}
        </View>
      </View>
    );
  return (
    <View style={{ gap: sp(12) }}>
      <View style={{ marginHorizontal: -gutter, marginTop: sp(-14) }}>{cover}</View>
      <TitleBlock {...head} />
      {children}
    </View>
  );
}
