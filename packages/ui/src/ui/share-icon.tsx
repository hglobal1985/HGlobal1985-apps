import Ionicons from "@expo/vector-icons/Ionicons";
import { Platform } from "react-native";

/** 是否為 Apple 平台（iPhone、iPad、Mac；原生 iOS 或網頁在這些裝置的瀏覽器）。 */
export const isApplePlatform = (): boolean => {
  if (Platform.OS === "ios") return true;
  if (Platform.OS !== "web" || typeof navigator === "undefined") return false;
  return /Mac|iPad|iPhone|iPod/.test(navigator.userAgent); // Mac 與 iOS 使用相同的分享圖示
};

/**
 * 分享圖示：永遠使用各平台系統預設的分享圖案——
 * iOS＝方框加向上箭頭（share-outline）；Android 與其他＝三個圓點相連（share-social-outline）。
 * 全站所有「分享」按鈕都用這個元件，不要自己畫別的圖示。
 */
/** 給只收圖示名稱的元件（例如 Button 的 icon、選單項目）用：和 ShareIcon 同一個判斷，蘋果＝share-outline、其他＝share-social-outline。 */
export const shareIconName = (): "share-outline" | "share-social-outline" => (isApplePlatform() ? "share-outline" : "share-social-outline");

export function ShareIcon({ size = 24, color, uiOnly }: { size?: number; color: string; /** 固定版面（例如全螢幕看圖工具列）：不吃至尊倍數。 */ uiOnly?: boolean }) {
  return <Ionicons name={isApplePlatform() ? "share-outline" : "share-social-outline"} size={size} color={color} {...(uiOnly ? ({ uiOnly: true } as object) : null)} />;
}
