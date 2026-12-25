/** 手機的一疊卡片：往右滑＝右邊那一顆，往左滑＝左邊那一顆。滑一半放開會彈回來。 */
import { useEffect, useMemo, useRef } from "react";
import { Animated, PanResponder, View } from "react-native";
import { feel } from "@kit/feel";
import { motion, shadow, useTheme } from "@kit/theme";
import { Text } from "@kit/ui";
import { TaskCard, type CardUse } from "./card.tsx";
import { sideOf, type Task } from "./model.ts";

export function Deck({ t, behind, use, width }: { t: Task; /** 後面還有幾張（畫最多兩張的邊）。 */ behind: number; use: CardUse; width: number }) {
  const { c, sz } = useTheme();
  const x = useRef(new Animated.Value(0)).current;
  const rise = useRef(new Animated.Value(1)).current;
  const live = useRef({ t, use, width });
  live.current = { t, use, width };
  // 換下一張：從後面浮上來。
  useEffect(() => {
    x.setValue(0);
    rise.setValue(0);
    Animated.timing(rise, { toValue: 1, duration: motion.base, useNativeDriver: false }).start();
  }, [t.key, x, rise]);
  const pan = useMemo(() => {
    const back = () => Animated.spring(x, { toValue: 0, friction: 7, tension: 70, useNativeDriver: false }).start();
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.4,
      onPanResponderMove: (_, g) => x.setValue(g.dx),
      onPanResponderTerminate: back,
      onPanResponderRelease: (_, g) => {
        const { t: now, use: u, width: w } = live.current;
        const side = sideOf(g.dx, g.vx, w);
        const b = side === "right" ? now.main : side === "left" ? now.no : null;
        // 要先填一句話的、要打開別頁的：卡片留在原地。
        const stay = !side || !!b?.ask || (side === "right" && !b);
        const act = () => (b ? u.onPress(b) : side === "right" ? u.onOpen() : side === "left" ? u.onLater() : undefined);
        if (stay) {
          back();
          return act();
        }
        feel(side === "right" ? "done" : "tap");
        Animated.timing(x, { toValue: (side === "right" ? 1 : -1) * w * 1.25, duration: 190, useNativeDriver: false }).start(act);
      },
    });
  }, [x]);
  const edge = (i: number) => (
    <View key={i} style={{ position: "absolute", left: sz(10) * i, right: sz(10) * i, top: sz(16) * i, bottom: -sz(13) * i, borderRadius: sz(28), backgroundColor: c.surface, opacity: i === 1 ? 0.82 : 0.6, boxShadow: shadow.card }} />
  );
  const show = (to: number) => x.interpolate({ inputRange: to > 0 ? [20, 110] : [-110, -20], outputRange: to > 0 ? [0, 1] : [1, 0], extrapolate: "clamp" });
  const flag = (side: 1 | -1, label: string) => (
    <Animated.View style={{ pointerEvents: "none", position: "absolute", top: sz(18), [side > 0 ? "left" : "right"]: sz(18), opacity: show(side), backgroundColor: side > 0 ? c.accent : c.text, borderRadius: 999, paddingHorizontal: sz(16), paddingVertical: sz(8) }}>
      <Text variant="headline" style={{ color: side > 0 ? c.textOnAccent : c.surface }}>
        {label}
      </Text>
    </Animated.View>
  );
  return (
    <View style={{ marginBottom: sz(13) * Math.min(2, behind) }}>
      {behind > 1 ? edge(2) : null}
      {behind > 0 ? edge(1) : null}
      <Animated.View
        {...pan.panHandlers}
        style={[
          { transform: [{ translateX: x }, { rotate: x.interpolate({ inputRange: [-400, 400], outputRange: ["-7deg", "7deg"] }) }, { scale: rise.interpolate({ inputRange: [0, 1], outputRange: [0.955, 1] }) }] },
          { touchAction: "pan-y", userSelect: "none" } as object,
        ]}
      >
        <TaskCard
          t={t}
          use={use}
          over={
            <>
              {flag(1, t.main?.label ?? "去看看")}
              {flag(-1, t.no?.label ?? "晚點再看")}
            </>
          }
        />
      </Animated.View>
    </View>
  );
}
