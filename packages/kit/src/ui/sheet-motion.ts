/** 面板怎麼動（手機 App 版）：從下面彈上來、手指拖著走、放手彈回去或滑下去。 */
import { useEffect, useMemo, useRef } from "react";
import { Animated, useWindowDimensions } from "react-native";

export type SheetMotion = {
  /** 展開在面板和暗幕上：`<Animated.View {...m.panel}>`。 */
  panel: object;
  dim: object;
  /** 手指拖了多遠（往下是正的）。 */
  drag: (dy: number) => void;
  /** 放手，彈回原位。 */
  rest: () => void;
  /** 滑下去，滑完才叫 done。 */
  leave: (done: () => void) => void;
  /** 滑下去以後又不關了（例如他選「繼續編輯」）。 */
  back: () => void;
};
/** 開了多少（0～1）、要花幾毫秒到那裡：旁邊的影片跟著面板一起縮放。 */
export type Follow = (k: number, ms: number) => void;
export function useSheetMotion(_follow?: Follow): SheetMotion {
  const { height } = useWindowDimensions();
  const y = useRef(new Animated.Value(height)).current;
  const gone = useRef(false);
  const m = useMemo<SheetMotion>(() => {
    const rest = () => void Animated.spring(y, { toValue: 0, bounciness: 4, speed: 16, useNativeDriver: true }).start();
    return {
      panel: { style: { transform: [{ translateY: y }] } },
      dim: { style: { opacity: y.interpolate({ inputRange: [0, height], outputRange: [1, 0], extrapolate: "clamp" }) } },
      drag: (dy) => y.setValue(dy > 0 ? dy : dy / 4),
      rest,
      leave: (done) => {
        if (gone.current) return;
        gone.current = true;
        Animated.timing(y, { toValue: height, duration: 200, useNativeDriver: true }).start(() => done());
      },
      back: () => {
        gone.current = false;
        rest();
      },
    };
  }, [y, height]);
  useEffect(() => m.rest(), [m]);
  return m;
}
