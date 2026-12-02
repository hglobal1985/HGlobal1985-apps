/**
 * 四大基石展板的投射燈（杜杜龍 2026-12-02 打掉重寫）。
 * - 點展板：換下一個狀態（關燈＋11 種顏色，共 12 種循環）。
 * - 燈亮著時，光束頂端有一顆「圓形把手」：用手指（或滑鼠）抓住把手拖，光束頂端就 1:1 跟著手指走（左右＝偏角、上下＝長短）。
 *   只有把手可以拖、展板本身只負責「點一下換色」，兩件事不會互相搶手勢；把手的觸控範圍比看到的大。
 * - 四盞燈各自呼吸（明暗起伏），節奏快慢不一，不會同時亮暗。
 * - 顏色與角度記住最後的設定（拖曳時延後 0.5 秒才存，不卡）。
 */
import * as SecureStore from "expo-secure-store";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, PanResponder, Platform, Pressable, View } from "react-native";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { useReduceMotion } from "./anim";
import { PANELS } from "./ada-panels";
import { nextScope } from "./svg-ids";

const INK = "#4a3a5a";
/** 投射燈 12 種狀態：0＝關燈，1～11＝十一種顏色。 */
const BEAM_COLORS = ["", "#ff1230", "#ff7a00", "#ffee00", "#8dff00", "#00ff6a", "#00f0ff", "#0a5cff", "#6a1bff", "#e100ff", "#ff0a9c", "#ffffff"];
/** 四盞燈的呼吸週期（毫秒，單程）與起始延遲：有快有慢、不同步。 */
const BREATH: { ms: number; delay: number }[] = [{ ms: 1100, delay: 0 }, { ms: 2600, delay: 700 }, { ms: 1700, delay: 1500 }, { ms: 3400, delay: 300 }];
const LIGHT_KEY = "check.hall.lights";
type Aim = { c: number; ax: number; ay: number }; // c＝顏色編號、ax＝左右偏角、ay＝光束長度倍率
const AIM0: Aim = { c: 0, ax: 0, ay: 1 };
const MAX_DX = 90; // 光束頂端左右最多偏多少（場景座標）
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const nextColor = (c: number) => (c + 1 + Math.floor(Math.random() * (BEAM_COLORS.length - 1))) % BEAM_COLORS.length; // 隨機換到不同的狀態（含關燈）

const save = (a: Aim[]) => {
  try {
    const v = JSON.stringify(a);
    if (Platform.OS === "web") window.localStorage.setItem(LIGHT_KEY, v);
    else void SecureStore.setItemAsync(LIGHT_KEY, v);
  } catch {
    /* 存不了就算了（下次進來回到全關） */
  }
};
const load = async (): Promise<Aim[] | null> => {
  try {
    const v = Platform.OS === "web" ? window.localStorage.getItem(LIGHT_KEY) : await SecureStore.getItemAsync(LIGHT_KEY);
    const a = v ? (JSON.parse(v) as Aim[]) : null;
    return Array.isArray(a) && a.length === PANELS.length ? a.map((x) => ({ c: clamp(Number(x.c) || 0, 0, BEAM_COLORS.length - 1), ax: Number(x.ax) || 0, ay: clamp(Number(x.ay) || 1, 0.35, 1.45) })) : null;
  } catch {
    return null;
  }
};

/** 四盞燈的總管：載入／儲存設定，把每片展板的燈交給 Light。 */
export function Spotlights({ s, dy, width, height, zr }: { s: number; dy: number; width: number; height: number; zr: { current: number } }) {
  const [aims, setAims] = useState<Aim[]>(() => PANELS.map(() => AIM0));
  const loaded = useRef(false);
  useEffect(() => {
    void load().then((a) => {
      if (a) setAims(a);
      loaded.current = true;
    });
  }, []);
  useEffect(() => {
    if (!loaded.current) return;
    const t = setTimeout(() => save(aims), 500);
    return () => clearTimeout(t);
  }, [aims]);
  const change = useCallback((i: number, f: (a: Aim) => Aim) => setAims((cur) => cur.map((a, k) => (k === i ? f(a) : a))), []);
  return (
    <View style={{ position: "absolute", left: 0, top: 0, width, height }} pointerEvents="box-none">
      {PANELS.map((p, i) => (
        <Light key={p.word} i={i} s={s} dy={dy} width={width} height={height} zr={zr} aim={aims[i]!} onChange={change} />
      ))}
    </View>
  );
}

const Light = memo(function Light({ i, s, dy, width, height, zr, aim, onChange }: { i: number; s: number; dy: number; width: number; height: number; zr: { current: number }; aim: Aim; onChange: (i: number, f: (a: Aim) => Aim) => void }) {
  const p = PANELS[i]!;
  const L = p.h - 20; // 光束長度的基準
  const baseY = p.y + dy + p.h - 8; // 燈座的高度
  const cx = p.x + p.w / 2;
  const on = aim.c !== 0;
  const color = BEAM_COLORS[aim.c] || "#fff";
  const gid = useMemo(() => `beam-${nextScope()}`, []);
  const len = L * aim.ay;
  const tipX = cx + aim.ax * aim.ay;
  const tipY = baseY - len;

  // 各自的呼吸（快慢不同）
  const reduce = useReduceMotion();
  const breathe = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduce || !on) return;
    const { ms, delay } = BREATH[i % BREATH.length]!;
    const loop = Animated.loop(Animated.sequence([Animated.timing(breathe, { toValue: 0.22, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: true }), Animated.timing(breathe, { toValue: 1, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: true })]));
    const t = setTimeout(() => loop.start(), delay);
    return () => {
      clearTimeout(t);
      loop.stop();
    };
  }, [breathe, i, on, reduce]);

  // 抓住把手拖：光束頂端 1:1 跟著手指
  const cur = useRef(aim);
  cur.current = aim;
  const start = useRef({ dx: 0, len: 0 });
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          start.current = { dx: cur.current.ax * cur.current.ay, len: L * cur.current.ay };
        },
        onPanResponderMove: (_, g) => {
          const k = s * (zr.current || 1); // 場景座標換算成畫面像素（含國旗前進時的放大）
          const ay = clamp((start.current.len - g.dy / k) / L, 0.35, 1.45);
          const dx = clamp(start.current.dx + g.dx / k, -MAX_DX, MAX_DX);
          onChange(i, (a) => ({ ...a, ax: dx / ay, ay }));
        },
      }),
    [L, i, onChange, s, zr],
  );

  const beam = (k: number) => {
    const lx = p.x + p.w * k;
    const tx = lx + aim.ax * aim.ay; // 偏角：越長偏越多
    const spread = p.w * 0.2 + len * 0.16;
    return `M${lx - 4} ${baseY}L${tx - spread} ${tipY}L${tx + spread} ${tipY}L${lx + 4} ${baseY}z`;
  };
  const web = Platform.OS === "web";
  return (
    <>
      {on ? (
        <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width, height, opacity: breathe }}>
          <Svg width={width} height={height} viewBox={`0 0 ${width / s} ${height / s}`}>
            <Defs>
              <LinearGradient id={gid} x1="0" y1="1" x2="0" y2="0">
                <Stop offset="0" stopColor={color} stopOpacity={0.95} />
                <Stop offset="1" stopColor={color} stopOpacity={0.12} />
              </LinearGradient>
            </Defs>
            <Path d={beam(0.28)} fill={`url(#${gid})`} />
            <Path d={beam(0.72)} fill={`url(#${gid})`} />
          </Svg>
        </Animated.View>
      ) : null}
      {/* 展板本身：點一下換顏色 */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${p.word}展板投射燈：點一下換顏色`}
        onPress={() => onChange(i, (a) => ({ ...a, c: nextColor(a.c) }))}
        style={[{ position: "absolute", left: p.x * s, top: (p.y + dy) * s, width: p.w * s, height: p.h * s }, (web ? { cursor: "pointer", userSelect: "none" } : null) as object]}
      />
      {/* 把手：只有燈亮著才出現；觸控範圍比圓點大一圈 */}
      {on ? (
        <View
          {...pan.panHandlers}
          accessibilityRole="adjustable"
          accessibilityLabel={`${p.word}投射燈把手：拖曳調整光束`}
          {...(web ? { dataSet: { noPullRefresh: "" } } : {})}
          style={[{ position: "absolute", left: tipX * s - 26, top: tipY * s - 26, width: 52, height: 52, alignItems: "center", justifyContent: "center" }, (web ? { touchAction: "none", cursor: "grab", userSelect: "none" } : null) as object]}
        >
          <View pointerEvents="none" style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: color, borderWidth: 3, borderColor: INK, shadowColor: "#000", shadowOpacity: 0.35, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } }} />
        </View>
      ) : null}
    </>
  );
});
