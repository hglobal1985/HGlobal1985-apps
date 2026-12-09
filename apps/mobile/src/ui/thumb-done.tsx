import Ionicons from "@expo/vector-icons/Ionicons";
import { View } from "react-native";
import { useTheme } from "@/theme/theme";
import { THUMB_TEXT_FX } from "@/ui/thumb-duration";

/**
 * 縮圖上的「已完成」綠色勾勾（杜杜龍 2026-12-08）：只有圖示、不寫「已完成」文字；
 * 描邊與陰影和縮圖上的白字、小圖示同一份（`THUMB_TEXT_FX`）。勾勾本身是白色（綠圓底下墊一個白點）。
 * 位置不在這裡決定（杜杜龍 2026-12-09）：由 `ThumbCornerMark` 排在右側直排的第二順位。要改長相只改這裡。
 */
export function ThumbDone({ size = 16 }: { size?: number }) {
  const { c } = useTheme();
  const dot = Math.round(size * 0.5);
  return (
    <View pointerEvents="none" accessibilityLabel="已完成" style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <View style={{ position: "absolute", width: dot, height: dot, borderRadius: dot / 2, backgroundColor: "#fff" }} />
      <Ionicons name="checkmark-circle" size={size} style={{ ...THUMB_TEXT_FX, color: c.success }} />
    </View>
  );
}
