/**
 * 所有「可以按的東西」的底：按下去縮一下、出聲、震動。
 *   <Press label="關閉" onPress={close}>…</Press>
 *   <Press href="/courses/abc" squeeze="row">…</Press>
 * 不要直接用 Pressable、TouchableOpacity。
 */
import { router } from "expo-router";
import { useRef } from "react";
import { Animated, Pressable } from "react-native";
import { feel } from "../feel/feel.ts";
import { motion } from "../theme/tokens.ts";
import { useReducedMotion } from "../theme/device";
import type { PressProps } from "./press-types.ts";

const Box = Animated.createAnimatedComponent(Pressable);

export function Press({ children, style, onPress, href, squeeze = "button", sound = "tap", label, role = href ? "link" : "button", onPressIn, onPressOut, ...rest }: PressProps) {
  const scale = useRef(new Animated.Value(1)).current;
  const still = useReducedMotion();
  const to = (v: number) => {
    if (squeeze !== "none" && !still) Animated.spring(scale, { toValue: v, speed: 1000 / motion.press, bounciness: 6, useNativeDriver: true }).start();
  };
  return (
    <Box
      {...rest}
      role={role}
      aria-label={label}
      onPress={() => {
        feel(sound);
        onPress?.();
        if (href) router.push(href as never);
      }}
      onPressIn={(e) => {
        to(squeeze === "row" ? 0.985 : 0.955);
        if (href) router.prefetch(href as never);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        to(1);
        onPressOut?.(e);
      }}
      style={[style, { transform: [{ scale }] }]}
    >
      {children}
    </Box>
  );
}
export type { PressProps } from "./press-types.ts";
