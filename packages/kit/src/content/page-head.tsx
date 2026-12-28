/**
 * 系列、品牌、清單這種「一張大圖＋名稱」的頁首。手機：圖放滿整個寬度，下面是名稱和按鈕；平板、電腦：左圖右字。
 * 放在 Screen 裡的第一個。cover 自己決定畫什麼（通常是 <Cover ratio={useHeadRatio()} />）。
 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { useLayout, useTheme } from "../theme/index.ts";
import { Text } from "../ui/text.tsx";

export type PageHeadProps = {
  cover: ReactNode;
  title: string;
  /** 名稱前面的圖（品牌標誌）。 */
  logo?: ReactNode;
  lines?: (string | null | undefined | false)[];
  /** 訂閱、分享、收藏那一排。 */
  actions?: ReactNode;
  children?: ReactNode;
};
/** 手機上矮一點，名稱和按鈕才不會被擠到第二個畫面。 */
export const useHeadRatio = (): number => (useLayout().large ? 16 / 9 : 2.05);
export function PageHead({ cover, title, logo, lines = [], actions, children }: PageHeadProps) {
  const { sp } = useTheme();
  const { gutter, large } = useLayout();
  const about = lines.map((t) =>
    t ? (
      <Text key={t} variant="callout" tone="muted" lines={3}>
        {t}
      </Text>
    ) : null,
  );
  if (large)
    return (
      <View style={{ flexDirection: "row", gap: sp(24) }}>
        <View style={{ width: "42%", maxWidth: 460, borderRadius: 18, overflow: "hidden" }}>{cover}</View>
        <View style={{ flex: 1, gap: sp(12), justifyContent: "center" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12) }}>
            {logo}
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text variant="title" role="heading" aria-level={1} lines={3}>
                {title}
              </Text>
              {about}
            </View>
          </View>
          {actions ? <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: sp(10) }}>{actions}</View> : null}
          {children}
        </View>
      </View>
    );
  // 手機：名稱在上面的工具列已經有了，這裡不再寫一次。
  return (
    <View style={{ gap: sp(12) }}>
      <View style={{ marginHorizontal: -gutter, marginTop: sp(-14) }}>{cover}</View>
      {logo || actions || about.some(Boolean) ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: sp(10) }}>
          {logo}
          <View style={{ flexGrow: 1, flexBasis: 150, minWidth: 0 }}>{about}</View>
          {actions}
        </View>
      ) : null}
      {children}
    </View>
  );
}
