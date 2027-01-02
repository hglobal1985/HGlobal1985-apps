/** 文字：`<Text variant="title">標題</Text>`。字級、行高會自動跟著平板和「簡單畫面」放大，不要自己乘。 */
import { Children, type ReactNode } from "react";
import { StyleSheet, Text as RNText, type StyleProp, type TextProps as RNTextProps, type TextStyle } from "react-native";
import { thinDot } from "../../../shared/src/text.ts";
import { useTheme } from "../theme/theme.tsx";
import { type, type Colors, type TypeName } from "../theme/tokens.ts";

export type Tone = "default" | "muted" | "accent" | "danger" | "warning" | "success" | "onAccent";
const TONE: Record<Tone, keyof Colors> = { default: "text", muted: "textMuted", accent: "accentText", danger: "danger", warning: "warning", success: "success", onAccent: "textOnAccent" };

export type TextProps = Omit<RNTextProps, "style"> & {
  /** display 28、title 20、headline 17 粗、body 16（預設）、callout 14、caption 13、tiny 12 粗。 */
  variant?: TypeName;
  tone?: Tone;
  bold?: boolean;
  /** 最多幾行，放不下顯示「…」。字放得很大時，兩行以上的會自動多給兩行。 */
  lines?: number;
  center?: boolean;
  /** 字級固定，不跟著放大（疊在圖片上、版面固定的地方）。"label"＝疊在圖片上的小標籤：和按鈕、圖示一樣，平板上大一點點，不然看不清楚。 */
  fixed?: boolean | "label";
  style?: StyleProp<TextStyle>;
  children?: ReactNode;
};

const dots = (x: ReactNode): ReactNode => (typeof x === "string" ? thinDot(x) : Array.isArray(x) ? x.map(dots) : x);

export function Text({ variant = "body", tone = "default", bold, lines, center, fixed, style, numberOfLines, children, ...rest }: TextProps) {
  const { c, fs, sz, big, heavy } = useTheme();
  const max = lines ?? numberOfLines;
  const base = type[variant];
  const own = StyleSheet.flatten(style) as TextStyle | undefined;
  const size = own?.fontSize ?? base.fontSize;
  // 只改了字級、沒改行高：行高照比例跟著變，字才不會擠在一起。
  const line = own?.lineHeight ?? (own?.fontSize ? Math.round((base.lineHeight / base.fontSize) * own.fontSize) : base.lineHeight);
  const weight = bold ? "700" : base.fontWeight;
  const k = fixed === "label" ? sz : fixed ? (n: number) => n : fs;
  return (
    <RNText
      {...rest}
      numberOfLines={big && max && max > 1 ? max + 2 : max}
      style={[{ color: c[TONE[tone]], fontWeight: !heavy ? weight : Number(weight) >= 600 ? "900" : "700", textAlign: center ? "center" : undefined }, own, { fontSize: k(size), lineHeight: k(line) }]}
    >
      {Array.isArray(children) ? Children.map(children, dots) : dots(children)}
    </RNText>
  );
}
/** 舊名稱（搬舊畫面時不用改）。 */
export const AppText = Text;
