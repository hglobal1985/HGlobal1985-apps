import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";

/** 影片中央圓鈕的大小＝YouTube 自己中央暫停圖示的大小（68），兩個疊在一起一模一樣大（杜杜龍 2026-12-22）。 */
export const CENTER_ROUND = 68;

/**
 * 影片正中央的圓形按鈕（杜杜龍 2026-12-22「做成共用元件模組」）：黑色半透明底＋白色圖示，和 Mux 影片中央的按鈕同一款設計。
 * 短影音用它蓋住 YouTube 自己的暫停圖示（按了＝靜音／打開聲音），點畫面切換靜音時的提示也用它。不可另做。
 * 給 onPress＝可以按；沒給＝只是提示（不擋點擊）。
 */
export function CenterRound({ icon, onPress, label, style, size = CENTER_ROUND }: { icon: ComponentProps<typeof Ionicons>["name"]; onPress?: () => void; label?: string; style?: StyleProp<ViewStyle>; size?: number }) {
  const box: ViewStyle = { width: size, height: size, borderRadius: size / 2, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center" };
  const glyph = <Ionicons name={icon} size={Math.round(size * 0.47)} color="#FFFFFF" />;
  return onPress ? (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={8} style={[box, style]}>
      {glyph}
    </Pressable>
  ) : (
    <View pointerEvents="none" style={[box, style]}>
      {glyph}
    </View>
  );
}
