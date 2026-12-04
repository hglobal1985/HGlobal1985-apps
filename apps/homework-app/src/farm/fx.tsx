/**
 * 蠟筆塗鴉風格專用的「遊戲動畫」零件（杜杜龍 2026-12-02：蠟筆風格的動畫要更強、更明顯、更有遊戲性；其他風格不動）。
 * 規則：①只在 `useSkin().hand` 為 true 時使用 ②全部用 React Native 的 Animated（useNativeDriver，除了數字滾動）
 * ③使用者開了系統「減少動態效果」就只顯示結果、不播動畫 ④動畫不擋操作（pointerEvents none）。
 * 這個檔案不可 import `./ui`（ui 會 import 它）。
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, Pressable, StyleSheet, View, type GestureResponderEvent, type StyleProp, type ViewStyle } from "react-native";
import { SvgXml } from "react-native-svg";
import { useReduceMotion } from "./anim";
import { useSkin } from "./themes";
import { INK } from "./util";

const starXml = (fill: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 1.5l2.7 7.3 7.6.4-6 4.7 2.1 7.4L12 17.3 5.6 21.3l2.1-7.4-6-4.7 7.6-.4z" fill="${fill}" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/></svg>`;
const heartXml = (fill: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 22"><path d="M12 20C3 13.5 1.5 8 5 4.5 8 2 11 3.5 12 6.5 13 3.5 16 2 19 4.5 22.5 8 21 13.5 12 20z" fill="${fill}" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/></svg>`;
/** 用一個 0→1 的值慢慢循環。 */
function useLoopValue(ms: number, opts: { yoyo?: boolean; delay?: number; pause?: number } = {}) {
  const { yoyo = true, delay = 0, pause = 0 } = opts;
  const v = useRef(new Animated.Value(0)).current;
  const reduce = useReduceMotion();
  useEffect(() => {
    if (reduce) return;
    const a = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(v, { toValue: 1, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ...(yoyo ? [Animated.timing(v, { toValue: 0, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: true })] : [Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver: true })]),
        ...(pause ? [Animated.delay(pause)] : []),
      ]),
    );
    a.start();
    return () => a.stop();
  }, [v, ms, yoyo, delay, pause, reduce]);
  return v;
}

/** 一閃一閃的星星。 */
export function Twinkle({ size = 14, color = "#ffd23f", delay = 0, style }: { size?: number; color?: string; delay?: number; style?: StyleProp<ViewStyle> }) {
  const v = useRef(new Animated.Value(0)).current;
  const reduce = useReduceMotion();
  useEffect(() => {
    if (reduce) return;
    const a = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(v, { toValue: 1, duration: 420, easing: Easing.out(Easing.back(2.2)), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: 380, easing: Easing.in(Easing.quad), useNativeDriver: true }),
        Animated.delay(900),
      ]),
    );
    a.start();
    return () => a.stop();
  }, [v, delay, reduce]);
  if (reduce) return null;
  return (
    <Animated.View pointerEvents="none" style={[{ position: "absolute", opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }) }, { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ["-40deg", "20deg"] }) }] }, style]}>
      <SvgXml xml={starXml(color)} width={size} height={size} />
    </Animated.View>
  );
}

/** 按下去「啵」一下：用彈簧縮小再彈回來。 */
export function usePressSquish(enabled = true) {
  const s = useRef(new Animated.Value(1)).current;
  const spring = (to: number) => Animated.spring(s, { toValue: to, friction: 4, tension: 260, useNativeDriver: true }).start();
  return {
    style: enabled ? { transform: [{ scale: s }] } : undefined,
    onPressIn: () => enabled && spring(0.9),
    onPressOut: () => enabled && spring(1),
  };
}
export function Squish({ children, onPress, disabled, style, ...a11y }: { children: ReactNode; onPress?: (e: GestureResponderEvent) => void; disabled?: boolean; style?: StyleProp<ViewStyle>; accessibilityRole?: "button"; accessibilityLabel?: string; accessibilityState?: { selected?: boolean; disabled?: boolean } }) {
  const p = usePressSquish();
  return (
    <Pressable {...a11y} disabled={disabled} onPress={onPress} onPressIn={p.onPressIn} onPressOut={p.onPressOut} style={style}>
      <Animated.View style={p.style}>{children}</Animated.View>
    </Pressable>
  );
}

let enterSeq = 0;
let enterLast = 0;
/** 進場「彈」出來：卡片一張接一張往上彈（同一批進來的會依序延遲）。 */
export function useEnter(enabled = true) {
  const v = useRef(new Animated.Value(enabled ? 0 : 1)).current;
  const reduce = useReduceMotion();
  useEffect(() => {
    if (!enabled) return;
    if (reduce) {
      v.setValue(1);
      return;
    }
    const now = Date.now();
    if (now - enterLast > 500) enterSeq = 0;
    enterLast = now;
    const delay = Math.min(enterSeq++, 9) * 75;
    Animated.timing(v, { toValue: 1, duration: 520, delay, easing: Easing.out(Easing.back(1.7)), useNativeDriver: true }).start();
  }, [v, enabled, reduce]);
  if (!enabled) return undefined;
  return {
    opacity: v.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0, 1, 1] }),
    transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [26, 0] }) }, { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] }) }, { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ["-1.6deg", "0deg"] }) }],
  };
}

/** 隔一陣子「搖一搖」吸引注意（主要按鈕用）。 */
export function useWiggle(enabled: boolean, delay = 0) {
  const v = useRef(new Animated.Value(0)).current;
  const reduce = useReduceMotion();
  useEffect(() => {
    if (!enabled || reduce) return;
    const seg = (to: number) => Animated.timing(v, { toValue: to, duration: 90, easing: Easing.inOut(Easing.sin), useNativeDriver: true });
    const a = Animated.loop(Animated.sequence([Animated.delay(delay + 3200), seg(1), seg(-1), seg(0.7), seg(-0.7), seg(0)]));
    a.start();
    return () => a.stop();
  }, [v, enabled, delay, reduce]);
  return enabled ? { transform: [{ rotate: v.interpolate({ inputRange: [-1, 1], outputRange: ["-2.4deg", "2.4deg"] }) }, { scale: v.interpolate({ inputRange: [-1, 0, 1], outputRange: [1.03, 1, 1.03] }) }] } : undefined;
}

/** 角色／道具「跳一跳」：蹲下、彈起、落地壓扁。 */
export function Hop({ children, height = 10, delay = 0, pause = 900, style }: { children: ReactNode; height?: number; delay?: number; pause?: number; style?: StyleProp<ViewStyle> }) {
  const v = useRef(new Animated.Value(0)).current;
  const reduce = useReduceMotion();
  useEffect(() => {
    if (reduce) return;
    const t = (to: number, ms: number, e: (x: number) => number) => Animated.timing(v, { toValue: to, duration: ms, easing: e, useNativeDriver: true });
    const a = Animated.loop(Animated.sequence([Animated.delay(delay), t(-0.35, 140, Easing.out(Easing.quad)), t(1, 260, Easing.out(Easing.quad)), t(0, 240, Easing.in(Easing.quad)), t(-0.25, 90, Easing.out(Easing.quad)), t(0, 110, Easing.out(Easing.quad)), Animated.delay(pause)]));
    a.start();
    return () => a.stop();
  }, [v, delay, pause, reduce]);
  return (
    <Animated.View
      style={[
        {
          transform: [
            { translateY: v.interpolate({ inputRange: [-0.35, 0, 1], outputRange: [height * 0.18, 0, -height] }) },
            { scaleY: v.interpolate({ inputRange: [-0.35, 0, 1], outputRange: [0.82, 1, 1.1] }) },
            { scaleX: v.interpolate({ inputRange: [-0.35, 0, 1], outputRange: [1.14, 1, 0.94] }) },
          ],
        },
        style,
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** 作物的「活著」動畫：種子呼吸、發芽搖、開花晃＋閃、結果跳＋雙星閃、枯萎慢慢垂下。 */
export function CropFx({ state, children, delay = 0 }: { state: string; children: ReactNode; delay?: number }) {
  const v = useLoopValue(state === "none" ? 1100 : state === "draft" ? 650 : state === "returned" ? 1500 : 800, { delay });
  const reduce = useReduceMotion();
  if (reduce) return <View>{children}</View>;
  if (state === "graded")
    return (
      <View>
        <Hop height={6} delay={delay} pause={1100}>{children}</Hop>
        <Twinkle size={11} style={{ right: -2, top: -2 }} delay={delay} />
        <Twinkle size={9} color="#ff6f91" style={{ left: 0, top: 4 }} delay={delay + 700} />
      </View>
    );
  const style =
    state === "none"
      ? { transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.14] }) }] }
      : state === "draft"
        ? { transform: [{ rotate: v.interpolate({ inputRange: [0, 1], outputRange: ["-9deg", "9deg"] }) }] }
        : state === "returned"
          ? { transform: [{ rotate: v.interpolate({ inputRange: [0, 1], outputRange: ["-3deg", "13deg"] }) }, { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, 2] }) }] }
          : { transform: [{ rotate: v.interpolate({ inputRange: [0, 1], outputRange: ["-11deg", "11deg"] }) }, { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [1, -2] }) }] };
  return (
    <View>
      <Animated.View style={style}>{children}</Animated.View>
      {state === "submitted" || state === "leader_ok" ? <Twinkle size={10} color={state === "leader_ok" ? "#ffc928" : "#fff"} style={{ right: -1, top: -1 }} delay={delay} /> : null}
    </View>
  );
}

/** 彩帶爆開：fire 變 true 的那一刻，從中心往四面八方噴出星星、愛心與彩色紙片。 */
export function Confetti({ fire, count = 34, style }: { fire: boolean; count?: number; style?: StyleProp<ViewStyle> }) {
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(0)).current;
  const pieces = useMemo(() => {
    const colors = ["#ff6f91", "#ffd23f", "#3fae4a", "#3d8bf2", "#ff9a3d", "#b07cff"];
    return Array.from({ length: count }, (_, i) => {
      const a = (i / count) * Math.PI * 2 + (i % 3) * 0.3;
      const dist = 90 + ((i * 53) % 110);
      return { a, dist, color: colors[i % colors.length]!, kind: i % 4, rot: ((i * 71) % 720) - 360, size: 9 + (i % 4) * 3, lift: 50 + ((i * 37) % 80) };
    });
  }, [count]);
  useEffect(() => {
    if (!fire || reduce) return;
    v.setValue(0);
    Animated.timing(v, { toValue: 1, duration: 1500, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [fire, reduce, v]);
  if (!fire || reduce) return null;
  return (
    <View pointerEvents="none" style={[{ position: "absolute", left: "50%", top: "30%", width: 0, height: 0 }, style]}>
      {pieces.map((p, i) => {
        const x = Math.cos(p.a) * p.dist;
        const y = Math.sin(p.a) * p.dist * 0.7;
        return (
          <Animated.View
            key={i}
            style={{
              position: "absolute",
              opacity: v.interpolate({ inputRange: [0, 0.05, 0.7, 1], outputRange: [0, 1, 1, 0] }),
              transform: [
                { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, x] }) },
                { translateY: v.interpolate({ inputRange: [0, 0.45, 1], outputRange: [0, y - p.lift, y + 120] }) },
                { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ["0deg", `${p.rot}deg`] }) },
                { scale: v.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0.2, 1.2, 0.9] }) },
              ],
            }}
          >
            {p.kind === 0 ? <SvgXml xml={starXml(p.color)} width={p.size + 6} height={p.size + 6} /> : p.kind === 1 ? <SvgXml xml={heartXml(p.color)} width={p.size + 4} height={p.size + 2} /> : <View style={{ width: p.size, height: p.kind === 2 ? p.size * 0.45 : p.size, borderRadius: p.kind === 2 ? 2 : p.size, backgroundColor: p.color, borderWidth: 1.5, borderColor: INK }} />}
          </Animated.View>
        );
      })}
    </View>
  );
}

/** 往上飄的小愛心／星星（登入畫面用）。 */
export function Floaters({ count = 7, style }: { count?: number; style?: StyleProp<ViewStyle> }) {
  const items = useMemo(() => Array.from({ length: count }, (_, i) => ({ left: `${8 + ((i * 97) % 84)}%` as const, ms: 3800 + ((i * 331) % 2600), delay: i * 520, heart: i % 2 === 0, color: ["#ff6f91", "#ffd23f", "#3fae4a", "#3d8bf2"][i % 4]!, size: 14 + (i % 3) * 5 })), [count]);
  return (
    <View pointerEvents="none" style={[{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, overflow: "hidden" }, style]}>
      {items.map((it, i) => (
        <Floater key={i} {...it} />
      ))}
    </View>
  );
}
function Floater({ left, ms, delay, heart, color, size }: { left: `${number}%`; ms: number; delay: number; heart: boolean; color: string; size: number }) {
  const v = useLoopValue(ms, { yoyo: false, delay });
  return (
    <Animated.View style={{ position: "absolute", left, bottom: -30, opacity: v.interpolate({ inputRange: [0, 0.1, 0.8, 1], outputRange: [0, 1, 1, 0] }), transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -640] }) }, { translateX: v.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, 14, 0, -14, 0] }) }, { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ["-20deg", "25deg"] }) }] }}>
      <SvgXml xml={heart ? heartXml(color) : starXml(color)} width={size} height={size} />
    </Animated.View>
  );
}

/** 進度條：一格一格依序「啵」亮起，最後一格會脈動。 */
export function PetalBar({ value, track, trackEdge, lit, litEdge, light }: { value: number; track: string; trackEdge: string; lit: string; litEdge: string; light?: boolean }) {
  const n = Math.round(Math.max(0, Math.min(1, value)) * 12);
  return (
    <View style={{ flexDirection: "row", gap: 3, alignItems: "center" }}>
      {Array.from({ length: 12 }, (_, i) => (
        <Petal key={i} index={i} on={i < n} last={i === n - 1} track={light ? "rgba(255,246,224,0.5)" : track} trackEdge={trackEdge} lit={lit} litEdge={litEdge} />
      ))}
    </View>
  );
}
function Petal({ index, on, last, track, trackEdge, lit, litEdge }: { index: number; on: boolean; last: boolean; track: string; trackEdge: string; lit: string; litEdge: string }) {
  const v = useRef(new Animated.Value(on ? 0 : 1)).current;
  const pulse = useLoopValue(650, { delay: index * 20 });
  const reduce = useReduceMotion();
  useEffect(() => {
    if (!on) {
      v.setValue(1);
      return;
    }
    if (reduce) return;
    v.setValue(0);
    Animated.timing(v, { toValue: 1, duration: 420, delay: 250 + index * 70, easing: Easing.out(Easing.back(3)), useNativeDriver: true }).start();
  }, [on, index, reduce, v]);
  const grow = on ? v.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }) : 1;
  return (
    <Animated.View style={{ flex: 1, height: 14, borderRadius: 7, backgroundColor: on ? lit : track, borderWidth: 1.6, borderColor: on ? litEdge : trackEdge, transform: [{ scaleY: grow }, { scaleX: last && !reduce ? pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.18] }) : 1 }] }} />
  );
}

/** 三顆星評價（依這堂的完成度）；亮起的星星依序彈出。 */
export function StarsRow({ stars, size = 15 }: { stars: number; size?: number }) {
  return (
    <View style={{ flexDirection: "row", gap: 2, justifyContent: "center", height: size + 2 }}>
      {[0, 1, 2].map((i) => (
        <StarPop key={i} on={i < stars} index={i} size={size} />
      ))}
    </View>
  );
}
function StarPop({ on, index, size }: { on: boolean; index: number; size: number }) {
  const v = useRef(new Animated.Value(on ? 0 : 1)).current;
  const reduce = useReduceMotion();
  useEffect(() => {
    if (!on || reduce) {
      v.setValue(1);
      return;
    }
    v.setValue(0);
    Animated.timing(v, { toValue: 1, duration: 480, delay: 400 + index * 140, easing: Easing.out(Easing.back(3)), useNativeDriver: true }).start();
  }, [on, index, reduce, v]);
  return (
    <Animated.View style={{ transform: [{ scale: on ? v.interpolate({ inputRange: [0, 1], outputRange: [0, 1] }) : 1 }, { rotate: on ? v.interpolate({ inputRange: [0, 1], outputRange: ["-90deg", "0deg"] }) : "0deg" }] }}>
      <SvgXml xml={starXml(on ? "#ffc928" : "#e8e2d0")} width={size} height={size} />
    </Animated.View>
  );
}

const celebrateListeners = new Set<() => void>();
/** 全螢幕慶祝（彩帶爆開）：領到獎勵、買到商品等開心的時刻呼叫。只有蠟筆風格會有畫面，其他風格什麼都不會發生。 */
export const celebrate = (): void => celebrateListeners.forEach((l) => l());
/** 放在根版面，接收 celebrate() 並播彩帶。 */
export function CelebrateHost() {
  const hand = useSkin().hand;
  const [n, setN] = useState(0);
  useEffect(() => {
    const l = () => setN((x) => x + 1);
    celebrateListeners.add(l);
    return () => {
      celebrateListeners.delete(l);
    };
  }, []);
  if (!hand || !n) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 50 }]}>
      <Confetti key={n} fire count={46} style={{ top: "38%" }} />
    </View>
  );
}

export { starXml, heartXml };
