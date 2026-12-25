/** 左右滑換一張：`<View {...useSwipe((by) => 換月(by))}>`。橫向超過 40 點、而且明顯比直向多才算，直著捲頁面不會誤觸。 */
import { useMemo, useRef } from "react";
import type { GestureResponderEvent } from "react-native";

export function useSwipe(onSwipe: (/** 手指往左＝1（下一張）、往右＝-1。 */ by: 1 | -1) => void) {
  const from = useRef<{ x: number; y: number } | null>(null);
  return useMemo(
    () => ({
      onTouchStart: (e: GestureResponderEvent) => {
        const t = e.nativeEvent.touches;
        from.current = t.length === 1 ? { x: t[0]!.pageX, y: t[0]!.pageY } : null;
      },
      onTouchEnd: (e: GestureResponderEvent) => {
        const [a, b] = [from.current, e.nativeEvent.changedTouches[0]];
        from.current = null;
        if (!a || !b) return;
        const [dx, dy] = [b.pageX - a.x, b.pageY - a.y];
        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.6) onSwipe(dx < 0 ? 1 : -1);
      },
    }),
    [onSwipe],
  );
}
