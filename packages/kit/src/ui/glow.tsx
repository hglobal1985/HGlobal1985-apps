/** 看得到行動條碼的時候，手機螢幕調到最亮，離開就恢復（手機 App 版）。網頁版見 glow.web.tsx。 */
import { setBrightnessAsync, restoreSystemBrightnessAsync, getBrightnessAsync } from "expo-brightness";
import { useEffect } from "react";
import { Platform } from "react-native";

export function useBright(): void {
  useEffect(() => {
    const was = getBrightnessAsync().catch(() => null);
    void was.then(() => setBrightnessAsync(1)).catch(() => undefined);
    return () => void was.then((x) => (Platform.OS === "android" ? restoreSystemBrightnessAsync() : x === null ? undefined : setBrightnessAsync(x))).catch(() => undefined);
  }, []);
}
export function Glow() {
  useBright();
  return null;
}
