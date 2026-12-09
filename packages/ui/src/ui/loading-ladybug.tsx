import { ActivityIndicator } from "react-native";
import { useTheme } from "@/theme/theme";
import { useLoadingSolo } from "./loading-solo";

/** iOS／Android：先用系統轉圈圈（小瓢蟲動畫目前只有網頁版，見 loading-ladybug.web.tsx；App 上架前補）。 */
export function LoadingLadybug({ size }: { size?: number }) {
  const { c } = useTheme();
  // 沒指定大小＝區塊讀取：全站同一時間只播一個（見 loading-solo.ts）；按鈕／播放鈕裡的（有指定大小）不受限。
  if (!useLoadingSolo("ladybug", size === undefined)) return null;
  size = size ?? 44;
  return <ActivityIndicator size={size > 30 ? "large" : "small"} color={c.accentText} accessibilityLabel="載入中" />;
}
