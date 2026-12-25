import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

/** 手機設定了「減少動態效果」：動畫改成直接出現。網頁、App 都通用。 */
export function useReducedMotion(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => alive && setOn(v));
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setOn);
    return () => {
      alive = false;
      sub?.remove?.();
    };
  }, []);
  return on;
}
