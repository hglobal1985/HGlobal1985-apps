import Ionicons from "@expo/vector-icons/Ionicons";
import { View } from "react-native";
import { useTheme } from "@/theme/theme";
import { THUMB_TEXT_FX } from "@/ui/thumb-duration";

/**
 * 縮圖左下角的「已完成」綠色勾勾（杜杜龍 2026-12-08）：只有圖示、不寫「已完成」文字；
 * 描邊與陰影和縮圖上的白字、右上角小圖示同一份（`THUMB_TEXT_FX`）。勾勾本身是白色（綠圓底下墊一個白點）。
 * 放在縮圖容器（relative、overflow hidden）裡；清單列縮圖（`RowThumb completed`）與至尊模式的單元列都用它，要改只改這裡。
 */
export function ThumbDone({ size = 16 }: { size?: number }) {
  const { c } = useTheme();
  const dot = Math.round(size * 0.5);
  return (
    <View pointerEvents="none" accessibilityLabel="已完成" style={{ position: "absolute", left: 4, bottom: 3, width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <View style={{ position: "absolute", width: dot, height: dot, borderRadius: dot / 2, backgroundColor: "#fff" }} />
      <Ionicons name="checkmark-circle" size={size} style={{ ...THUMB_TEXT_FX, color: c.success }} />
    </View>
  );
}
