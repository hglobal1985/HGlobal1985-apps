/** 按鈕裡、送出中的小圈圈。整頁讀取用 Loading，不用這個。 */
import { useEffect, useRef } from "react";
import { Animated, Easing } from "react-native";
import { Circle, Path, Svg } from "./svg";

export function Spinner({ size = 20, color }: { size?: number; color: string }) {
  const turn = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(turn, { toValue: 1, duration: 800, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [turn]);
  return (
    <Animated.View style={{ width: size, height: size, transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }] }}>
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Circle cx={12} cy={12} r={9} fill="none" stroke={color} strokeWidth={3} strokeOpacity={0.25} />
        <Path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" />
      </Svg>
    </Animated.View>
  );
}
