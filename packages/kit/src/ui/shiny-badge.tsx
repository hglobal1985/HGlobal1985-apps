/** 會閃光的大獎章（手機 App 版）：慢慢變大變小，上面四顆星星輪流亮一下。網頁版是 shiny-badge.web.tsx。 */
import { useEffect, useState } from "react";
import { Animated, Easing } from "react-native";
import { useReducedMotion } from "../theme/reduced.ts";
import { RankBadge } from "./rank-badge.tsx";
import { STARS, STAR_COLOR, type ShinyBadgeProps } from "./shiny-badge-stars.ts";

export function ShinyBadge({ badge, width = 56, label }: ShinyBadgeProps) {
  const still = useReducedMotion();
  const [big] = useState(() => new Animated.Value(0));
  const [stars] = useState(() => STARS.map(() => new Animated.Value(0)));
  useEffect(() => {
    if (still || !badge) return;
    const to = (v: Animated.Value, toValue: number, duration: number) => Animated.timing(v, { toValue, duration, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
    const all = Animated.parallel([
      Animated.loop(Animated.sequence([to(big, 1, 1300), to(big, 0, 1300)])),
      ...STARS.map((s, i) => Animated.sequence([Animated.delay(s.delay), Animated.loop(Animated.sequence([to(stars[i]!, 1, 260), to(stars[i]!, 0, 420), Animated.delay(s.period - 680)]))])),
    ]);
    all.start();
    return () => all.stop();
  }, [badge, big, stars, still]);
  if (!badge) return null;
  return (
    <Animated.View style={{ transform: [{ scale: big.interpolate({ inputRange: [0, 1], outputRange: [1, 1.1] }) }] }}>
      <RankBadge badge={badge} width={width} label={label} />
      {still
        ? null
        : STARS.map((s, i) => (
            <Animated.View key={i} style={{ position: "absolute", left: `${s.x * 100}%`, top: `${s.y * 100}%`, width: s.size * 0.6, height: s.size * 0.6, margin: -s.size * 0.3, borderRadius: 2, backgroundColor: STAR_COLOR, opacity: stars[i], transform: [{ rotate: "45deg" }, { scale: stars[i]! }] }} />
          ))}
    </Animated.View>
  );
}
