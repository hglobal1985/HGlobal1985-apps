/**
 * 兩指打開、捏起來：`<View {...usePinch((by) => …)}>`，by＝1 打開（放大）、-1 捏起來（縮小）。
 * 每打開三成算一次，手不用放開可以一直變。只用在「一列幾張」這種一格一格的；看圖放大用 ZoomBox。
 */
import { useMemo, useRef } from "react";
import type { GestureResponderEvent } from "react-native";

type Touches = GestureResponderEvent["nativeEvent"]["touches"];
const far = (t: Touches): number => Math.hypot(t[0]!.pageX - t[1]!.pageX, t[0]!.pageY - t[1]!.pageY);
export function usePinch(onStep: (by: 1 | -1) => void) {
  const gap = useRef(0);
  return useMemo(
    () => ({
      onTouchStart: ({ nativeEvent: { touches: t } }: GestureResponderEvent) => void (gap.current = t.length === 2 ? far(t) : 0),
      onTouchMove: ({ nativeEvent: { touches: t } }: GestureResponderEvent) => {
        if (t.length !== 2 || !gap.current) return;
        const [now, was] = [far(t), gap.current];
        if (now < was * 1.3 && now > was * 0.77) return;
        gap.current = now;
        onStep(now > was ? 1 : -1);
      },
      onTouchEnd: () => void (gap.current = 0),
    }),
    [onStep],
  );
}
