import { useEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Animated, Easing, type StyleProp, type ViewStyle } from "react-native";

/** 使用者在系統設定開了「減少動態效果」時，動畫一律跳過（動畫只是加分，不能擋住操作）。 */
export function useReduceMotion(): boolean {
  const [r, setR] = useState(false);
  useEffect(() => {
    let on = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => on && setR(v)).catch(() => {});
    return () => {
      on = false;
    };
  }, []);
  return r;
}

function useLoop(ms: number, yoyo = true, delay = 0) {
  const v = useRef(new Animated.Value(0)).current;
  const reduce = useReduceMotion();
  useEffect(() => {
    if (reduce) return;
    const a = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(v, { toValue: 1, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ...(yoyo ? [Animated.timing(v, { toValue: 0, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: true })] : []),
      ]),
    );
    a.start();
    return () => a.stop();
  }, [v, ms, yoyo, delay, reduce]);
  return v;
}

/** 作物輕輕搖。 */
export function Sway({ children, deg = 4, ms = 900, delay = 0, style }: { children: ReactNode; deg?: number; ms?: number; delay?: number; style?: StyleProp<ViewStyle> }) {
  const v = useLoop(ms, true, delay);
  const rotate = v.interpolate({ inputRange: [0, 1], outputRange: [`-${deg}deg`, `${deg}deg`] });
  return <Animated.View style={[{ transform: [{ rotate }] }, style]}>{children}</Animated.View>;
}

/** 上下輕輕浮動（角色呼吸）。 */
export function Bob({ children, px = 3, ms = 500, style }: { children: ReactNode; px?: number; ms?: number; style?: StyleProp<ViewStyle> }) {
  const v = useLoop(ms);
  const translateY = v.interpolate({ inputRange: [0, 1], outputRange: [0, -px] });
  return <Animated.View style={[{ transform: [{ translateY }] }, style]}>{children}</Animated.View>;
}

/** 左右慢慢飄（雲）。 */
export function Drift({ children, dist = 40, ms = 7000, delay = 0, style }: { children: ReactNode; dist?: number; ms?: number; delay?: number; style?: StyleProp<ViewStyle> }) {
  const v = useLoop(ms, true, delay);
  const translateX = v.interpolate({ inputRange: [0, 1], outputRange: [0, dist] });
  return <Animated.View style={[{ transform: [{ translateX }] }, style]}>{children}</Animated.View>;
}

/** 進場時彈出來。 */
export function Pop({ children, delay = 0, style }: { children: ReactNode; delay?: number; style?: StyleProp<ViewStyle> }) {
  const v = useRef(new Animated.Value(0)).current;
  const reduce = useReduceMotion();
  useEffect(() => {
    if (reduce) {
      v.setValue(1);
      return;
    }
    Animated.timing(v, { toValue: 1, duration: 420, delay, easing: Easing.out(Easing.back(2)), useNativeDriver: true }).start();
  }, [v, delay, reduce]);
  return <Animated.View style={[{ opacity: v.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] }), transform: [{ scale: v }] }, style]}>{children}</Animated.View>;
}

/** 一個值從 0 跑到 1（給拋物線飛行用）。 */
export function runValue(v: Animated.Value, ms: number, delay = 0, easing: (t: number) => number = Easing.inOut(Easing.sin)): Promise<void> {
  return new Promise((res) => {
    Animated.timing(v, { toValue: 1, duration: ms, delay, easing, useNativeDriver: true }).start(() => res());
  });
}

/** 把起點到終點的拋物線切成幾個點，給 Animated 的 interpolate 用。 */
export function arc(from: number, to: number, lift: number, steps = 8) {
  const input: number[] = [];
  const out: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    input.push(t);
    out.push(from + (to - from) * t - lift * Math.sin(Math.PI * t));
  }
  return { input, out };
}
