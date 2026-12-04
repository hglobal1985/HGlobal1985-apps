/**
 * 四大基石展板的投射燈（杜杜龍 2026-12-02 打掉重寫）。
 * - 點展板：換下一個狀態（關燈＋11 種顏色，共 12 種循環）。
 * - 光束頂端有一顆「圓形把手」當作第一次使用的提示：只要拖曳過一次（任何一盞），把手就永遠消失（記在這支裝置上，離開再進來也不再顯示）。
 *   之後要調整光束：直接在展板上按住拖曳，拖的時候才出現把手、放開就消失。光束頂端 1:1 跟著手指走，
 *   角度與長度完全不受限制，整個畫面任何位置都能照（只限制不要拖出畫面外）。
 * - 四盞燈各自呼吸（明暗起伏），節奏快慢不一，不會同時亮暗。
 * - 顏色與角度記住最後的設定（拖曳時延後 0.5 秒才存，不卡）。
 */
import * as SecureStore from "expo-secure-store";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, PanResponder, Platform, View } from "react-native";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { useReduceMotion } from "./anim";
import { PANELS, W0, type Panel } from "./ada-panels";
import { nextScope } from "./svg-ids";

const INK = "#4a3a5a";
/** 投射燈 30 種狀態：0＝關燈，1～29＝二十九種顏色（亮色系、飽和色、粉彩、深色系都有）。 */
const BEAM_COLORS = [
  "",
  // 亮色系（飽和）
  "#ff1230", "#ff7a00", "#ffee00", "#8dff00", "#00ff6a", "#00f0ff", "#0a5cff", "#6a1bff", "#e100ff", "#ff0a9c", "#ffffff",
  // 粉彩／淺色系
  "#ffb3c7", "#ffd9a0", "#fff3a8", "#c5f5a8", "#a8f0e0", "#a8d8ff", "#d4b8ff",
  // 深色系
  "#8b0000", "#c2410c", "#7a5c00", "#14532d", "#0f766e", "#1e3a8a", "#3b0764", "#831843", "#4b2e1a", "#111827",
];
/** 四盞燈的呼吸週期（毫秒，單程）與起始延遲：有快有慢、不同步。 */
const BREATH: { ms: number; delay: number }[] = [{ ms: 1100, delay: 0 }, { ms: 2600, delay: 700 }, { ms: 1700, delay: 1500 }, { ms: 3400, delay: 300 }];
const LIGHT_KEY = "check.hall.lights";
const USED_KEY = "check.hall.lights.used"; // 已經拖曳過（把手提示不再顯示）
const markUsed = () => {
  try {
    if (Platform.OS === "web") window.localStorage.setItem(USED_KEY, "1");
    else void SecureStore.setItemAsync(USED_KEY, "1");
  } catch {
    /* 存不了就算了 */
  }
};
const readUsed = async (): Promise<boolean> => {
  try {
    return (Platform.OS === "web" ? window.localStorage.getItem(USED_KEY) : await SecureStore.getItemAsync(USED_KEY)) === "1";
  } catch {
    return false;
  }
};
type Aim = { c: number; tx: number; ty: number }; // c＝顏色編號；(tx, ty)＝光束頂端相對燈座中心的位置（場景座標，tx 向右、ty 向上，任意方向）
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const nextColor = (c: number) => (c + 1 + Math.floor(Math.random() * (BEAM_COLORS.length - 1))) % BEAM_COLORS.length; // 隨機換到不同的狀態（含關燈）

const defaultAim = (i: number): Aim => ({ c: 0, tx: 0, ty: PANELS[i]!.h - 20 });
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
    const a = v ? (JSON.parse(v) as { c?: number; tx?: number; ty?: number; ax?: number; ay?: number }[]) : null;
    if (!Array.isArray(a) || a.length !== PANELS.length) return null;
    return a.map((x, i) => {
      const c = clamp(Number(x.c) || 0, 0, BEAM_COLORS.length - 1);
      // 舊版存的是偏角 ax／長度倍率 ay，換算成頂端位置
      if (typeof x.tx === "number" && typeof x.ty === "number") return { c, tx: x.tx, ty: x.ty };
      const ay = clamp(Number(x.ay) || 1, 0.35, 1.45);
      return { c, tx: (Number(x.ax) || 0) * ay, ty: (PANELS[i]!.h - 20) * ay };
    });
  } catch {
    return null;
  }
};
/** 四盞燈的總管：載入／儲存設定，把每片展板的燈交給 Light。 */
export function Spotlights({ s, dy, width, height, zr, panels = PANELS, vw = W0 }: { s: number; dy: number; width: number; height: number; zr: { current: number }; panels?: Panel[]; vw?: number }) {
  const [aims, setAims] = useState<Aim[]>(() => PANELS.map((_, i) => defaultAim(i)));
  const loaded = useRef(false);
  const [hint, setHint] = useState(false); // 第一次使用的把手提示（讀完儲存空間確認沒用過才顯示）
  useEffect(() => {
    void Promise.all([load(), readUsed()]).then(([a, used]) => {
      if (a) setAims(a);
      setHint(!used);
      loaded.current = true;
    });
  }, []);
  const onUsed = useCallback(() => {
    setHint(false);
    markUsed();
  }, []);
  useEffect(() => {
    if (!loaded.current) return;
    const t = setTimeout(() => save(aims), 500);
    return () => clearTimeout(t);
  }, [aims]);
  const change = useCallback((i: number, f: (a: Aim) => Aim) => setAims((cur) => cur.map((a, k) => (k === i ? f(a) : a))), []);
  return (
    <View style={{ position: "absolute", left: 0, top: 0, width, height }} pointerEvents="box-none">
      {panels.map((p, i) => (
        <Light key={p.word} i={i} p={p} vw={vw} s={s} dy={dy} width={width} height={height} zr={zr} aim={aims[i]!} onChange={change} hint={hint} onUsed={onUsed} />
      ))}
    </View>
  );
}

const Light = memo(function Light({ i, p, vw, s, dy, width, height, zr, aim, onChange, hint, onUsed }: { i: number; p: Panel; vw: number; s: number; dy: number; width: number; height: number; zr: { current: number }; aim: Aim; onChange: (i: number, f: (a: Aim) => Aim) => void; hint: boolean; onUsed: () => void }) {
  const baseY = p.y + dy + p.h - 8; // 燈座的高度
  const cx = p.x + p.w / 2;
  const sceneH = height / s;
  const on = aim.c !== 0;
  const color = BEAM_COLORS[aim.c] || "#fff";
  const gid = useMemo(() => `beam-${nextScope()}`, []);
  const tipX = cx + aim.tx;
  const tipY = baseY - aim.ty;
  const len = Math.max(24, Math.hypot(aim.tx, aim.ty));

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

  // 拖曳：展板上或把手上都能拖，光束頂端 1:1 跟著手指；拖的時候顯示把手，放開就隱藏
  const [dragging, setDragging] = useState(false);
  const cur = useRef(aim);
  cur.current = aim;
  const start = useRef({ tx: 0, ty: 0 });
  const moved = useRef(false);
  const makePan = (tapChangesColor: boolean) =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        moved.current = false;
        start.current = { tx: cur.current.tx, ty: cur.current.ty };
      },
      onPanResponderMove: (_, g) => {
        if (!moved.current && Math.abs(g.dx) < 3 && Math.abs(g.dy) < 3) return;
        const first = !moved.current;
        moved.current = true;
        if (first) onUsed();
        setDragging(true);
        const k = s * (zr.current || 1); // 場景座標換算成畫面像素（含國旗前進時的放大）
        // 頂端位置：只限制不要拖出畫面，角度與距離不設限
        const x = clamp(cx + start.current.tx + g.dx / k, 0, vw);
        const y = clamp(baseY - start.current.ty + g.dy / k, 0, sceneH);
        onChange(i, (a) => ({ c: a.c === 0 && first ? 1 + Math.floor(Math.random() * (BEAM_COLORS.length - 1)) : a.c, tx: x - cx, ty: baseY - y }));
      },
      onPanResponderRelease: () => {
        setDragging(false);
        if (!moved.current && tapChangesColor) onChange(i, (a) => ({ ...a, c: nextColor(a.c) }));
      },
      onPanResponderTerminate: () => setDragging(false),
    });
  const bodyPan = useMemo(() => makePan(true), [i, s, cx, baseY, sceneH, onUsed]); // eslint-disable-line react-hooks/exhaustive-deps
  const handlePan = useMemo(() => makePan(false), [i, s, cx, baseY, sceneH, onUsed]); // eslint-disable-line react-hooks/exhaustive-deps

  const beam = (k: number) => {
    const lx = p.x + p.w * k;
    const tx = lx + aim.tx;
    const spread = p.w * 0.2 + len * 0.16;
    const nx = (-aim.ty / len) * spread; // 光束寬度的方向＝和光束方向垂直（任何角度都對）
    const ny = (-aim.tx / len) * spread;
    return `M${lx - 4} ${baseY}L${tx + nx} ${tipY + ny}L${tx - nx} ${tipY - ny}L${lx + 4} ${baseY}z`;
  };
  const web = Platform.OS === "web";
  const webStyle = (cursor: string) => (web ? { touchAction: "none", cursor, userSelect: "none" } : null) as object;
  return (
    <>
      {on ? (
        <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width, height, opacity: breathe }}>
          <Svg width={width} height={height} viewBox={`0 0 ${vw} ${sceneH}`}>
            <Defs>
              <LinearGradient id={gid} gradientUnits="userSpaceOnUse" x1={cx} y1={baseY} x2={tipX} y2={tipY}>
                <Stop offset="0" stopColor={color} stopOpacity={0.95} />
                <Stop offset="1" stopColor={color} stopOpacity={0.12} />
              </LinearGradient>
            </Defs>
            <Path d={beam(0.28)} fill={`url(#${gid})`} />
            <Path d={beam(0.72)} fill={`url(#${gid})`} />
          </Svg>
        </Animated.View>
      ) : null}
      {/* 展板本身：點一下換顏色、拖曳調整光束 */}
      <View
        {...bodyPan.panHandlers}
        accessibilityRole="button"
        accessibilityLabel={`${p.word}展板投射燈：點一下換顏色，拖曳調整光束`}
        style={[{ position: "absolute", left: p.x * s, top: (p.y + dy) * s, width: p.w * s, height: p.h * s }, webStyle("pointer")]}
      />
      {/* 把手：燈亮著、而且剛進來或正在拖曳時才出現；觸控範圍比圓點大一圈 */}
      {on && (hint || dragging) ? (
        <View
          {...handlePan.panHandlers}
          accessibilityRole="adjustable"
          accessibilityLabel={`${p.word}投射燈把手：拖曳調整光束`}
          style={[{ position: "absolute", left: tipX * s - 26, top: tipY * s - 26, width: 52, height: 52, alignItems: "center", justifyContent: "center" }, webStyle("grab")]}
        >
          <View pointerEvents="none" style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: color, borderWidth: 3, borderColor: INK, shadowColor: "#000", shadowOpacity: 0.35, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } }} />
        </View>
      ) : null}
    </>
  );
});
