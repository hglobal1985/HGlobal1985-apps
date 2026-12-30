/**
 * 捲到哪裡都貼在上面的一塊（課程頁的「列表、縮圖、附件」、中心頁的名稱＋分類，杜杜龍 2026-12-29、12-30）。
 * 一定要直接放在捲動的那一層底下，才會整頁都貼著；edge＝兩邊的留白，底色要蓋到邊，後面的字才不會露出來。
 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";

export function Stick({ edge, gap = 0, children }: { edge: number; /** 裡面放好幾塊時，中間留多少。 */ gap?: number; children: ReactNode }) {
  const { c, sp } = useTheme();
  return <View style={[{ top: 0, zIndex: 3, gap: sp(gap), marginHorizontal: -edge, marginVertical: -sp(7), paddingHorizontal: edge, paddingVertical: sp(7), backgroundColor: c.background }, { position: "sticky" } as object]}>{children}</View>;
}
