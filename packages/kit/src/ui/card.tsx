/** 白卡片。給 onPress 或 href 整張就可以按。 */
import type { ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { shadow } from "../theme/tokens.ts";
import { Press } from "./press";

export type CardProps = { children?: ReactNode; onPress?: () => void; href?: string; label?: string; /** 裡面不留白（自己排圖片）。 */ bare?: boolean; gap?: number; style?: StyleProp<ViewStyle> };
export function Card({ children, onPress, href, label, bare, gap = 8, style }: CardProps) {
  const { c, look, sp } = useTheme();
  const box: StyleProp<ViewStyle> = [
    { backgroundColor: c.surface, borderRadius: look.card.radius, borderWidth: look.card.line ? 1 : 0, borderColor: c.border, boxShadow: shadow[look.card.shadow], padding: bare ? 0 : sp(14), gap: sp(gap), overflow: bare ? "hidden" : undefined },
    style,
  ];
  return onPress || href ? (
    <Press squeeze="row" onPress={onPress} href={href} label={label} style={box}>
      {children}
    </Press>
  ) : (
    <View style={box}>{children}</View>
  );
}
