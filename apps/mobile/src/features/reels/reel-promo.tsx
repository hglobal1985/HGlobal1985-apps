/**
 * 訪客的登入提醒頁「養成一棵樹」（杜杜龍 2026-12-22 從五款設計圖選 A，取代原本整頁文字的「登入註冊的好處」；規則見 docs/rules/reels-home.md）：
 * 沒登入時，每滑 N 支短影音（後台「首頁短影音設定」，預設 10，0＝不顯示）插一整頁，可以照常往上滑走，再滑 N 支又出現一次。
 * 天空＋山丘＋一棵樹：小人澆水，樹上一顆一顆長出果實，每顆果實＝登入後才有的一個功能（只放 App 真的有的）。文字只有標題、果實名稱、按鈕。
 * 「免費登入」走既有登入流程（登入後回到短影音）。會員看不到；這一頁不算觀看、不記行為紀錄（沒有教材編號）。
 * 版面：整棵樹照這一頁的寬高等比例縮放，山丘永遠鋪滿寬度、貼著底部；手機開「減少動態效果」時不動。
 */
import Ionicons from "@expo/vector-icons/Ionicons";
import { openTab } from "@/lib/open-tab";
import { memo, useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import { useModeProfile } from "@/lib/app-mode";
import { iconScale } from "@/lib/icon-px";

type Icon = ComponentProps<typeof Ionicons>["name"];
const INK = "#14532D";
const GREEN = "#0C603C";
/** 設計圖的座標：寬 390，樹冠頂 158、樹根 588。 */
const W = 390;
const TOP = 158;
const BASE = 588;
/** 果實：位置、半徑、顏色、圖示、名稱、果梗歪的方向。之後功能有增減要同步改，只放真的有的功能。 */
const FRUITS: { x: number; y: number; r: number; color: string; icon: Icon; label: string; stem: number }[] = [
  { x: 82, y: 400, r: 34, color: "#F2545B", icon: "play", label: "看課程", stem: 4 },
  { x: 152, y: 300, r: 32, color: "#E07F0C", icon: "thumbs-up", label: "按讚", stem: 3 },
  { x: 238, y: 252, r: 35, color: "#8E5BD0", icon: "notifications", label: "新課通知", stem: -3 },
  { x: 316, y: 372, r: 34, color: "#2F80ED", icon: "cloud-upload", label: "存照片", stem: -4 },
  { x: 226, y: 394, r: 32, color: "#E23D88", icon: "chatbubbles", label: "聊天", stem: -3 },
];
/** 樹葉：每五個數字一片（x、y、角度、長度、顏色）。 */
const LEAVES = [88,366,85,51,0,89,362,32,54,1,97,335,288,48,2,69,384,130,59,1,96,396,77,59,1,90,355,288,50,2,112,336,312,59,1,107,374,31,56,2,88,371,90,49,2,88,362,303,49,2,111,341,318,53,1,78,367,153,52,0,78,390,110,45,0,52,371,167,53,2,75,364,170,62,0,119,376,24,55,1,304,357,99,57,1,301,339,228,50,0,303,334,255,54,0,330,367,44,49,0,330,351,15,60,1,303,310,265,44,1,304,349,116,56,2,305,341,245,55,1,304,353,105,55,0,306,344,119,45,0,287,366,131,62,2,335,364,35,52,0,308,345,41,57,2,304,339,244,45,1,296,338,210,45,2,296,379,105,56,0,183,264,172,51,0,201,285,79,56,1,209,239,299,45,1,195,290,91,58,1,201,257,313,45,1,148,241,204,51,2,172,228,235,57,1,179,277,139,61,2,235,233,324,50,2,149,271,170,50,1,162,256,190,56,1,185,280,122,53,1,230,254,346,45,2,232,299,46,56,0,221,236,313,52,1,195,213,269,48,0,198,270,76,55,1,228,290,42,58,0,152,247,198,48,2,162,235,219,54,1,216,250,329,45,2,175,248,214,60,2,196,260,279,45,2,209,253,326,50,0,146,300,31,51,1,110,307,140,59,1,133,292,34,55,1,115,289,184,59,1,158,303,24,48,1,145,283,335,46,2,145,316,60,47,0,116,317,118,49,0,130,290,256,50,2,151,308,40,55,2,138,294,27,59,1,131,296,83,60,0,253,267,244,50,1,266,267,282,61,2,267,265,283,52,0,262,307,91,62,1,264,288,48,47,2,276,314,64,51,2,268,263,286,60,0,235,305,145,47,2,258,290,134,60,2,295,290,7,59,1,274,255,291,47,2,285,284,355,62,0];
const LEAF_COLORS = [
  ["#2E8B4E", "#257342"],
  ["#46A862", "#38914F"],
  ["#69BF6B", "#55A95A"],
] as const;
/** 水滴從灑水壺口往樹根落下。 */
const DROPS = [
  { x: 181, d: 0 },
  { x: 187, d: 0.33 },
  { x: 184, d: 0.66 },
];
const NATIVE = Platform.OS !== "web";
/** 不跟著全站文字倍數放大：這一頁的字都跟著圖一起縮放（至尊模式另外乘 k）。 */
const NO_SCALE = { dataSet: { noScale: "" } } as object;
const WAVE = Array.from({ length: 13 }, (_, i) => i / 12);

/** 樹、小人、果梗（不會動的部分只畫一次）。 */
const Tree = memo(function Tree({ width, height }: { width: number; height: number }) {
  const leaves = useMemo(() => {
    const out = [];
    for (let i = 0; i < LEAVES.length; i += 5) {
      const [x, y, a, l, c] = LEAVES.slice(i, i + 5) as [number, number, number, number, 0 | 1 | 2];
      const p = (n: number) => Math.round(l * n * 10) / 10;
      out.push(
        <G key={i} transform={`translate(${x} ${y}) rotate(${a})`}>
          <Path d={`M0 0C${p(0.3)} ${p(-0.42)} ${p(0.8)} ${p(-0.36)} ${l} 0C${p(0.8)} ${p(0.36)} ${p(0.3)} ${p(0.42)} 0 0Z`} fill={LEAF_COLORS[c][0]} />
          <Path d={`M0 0C${p(0.3)} ${p(0.42)} ${p(0.8)} ${p(0.36)} ${l} 0Z`} fill={LEAF_COLORS[c][1]} />
        </G>,
      );
    }
    return out;
  }, []);
  return (
    <Svg width={width} height={height} viewBox={`0 ${TOP} ${W} ${BASE - TOP + 12}`}>
      <Path d="M186 588C190 500 172 450 190 350C193 330 203 330 205 350C214 450 204 510 216 588Z" fill="#7A4E2D" />
      <Path d="M192 440C150 420 120 400 96 372M203 420C250 400 280 385 300 350M198 360C180 320 160 300 140 288M200 360C215 320 235 300 252 288" stroke="#7A4E2D" strokeWidth={10} fill="none" strokeLinecap="round" />
      {leaves}
      {FRUITS.map((f) => (
        <Path key={f.label} d={`M${f.x} ${f.y - f.r + 2}q${f.stem} -14 ${f.stem * 1.6} -26`} stroke="#5B3A21" strokeWidth={4} fill="none" strokeLinecap="round" />
      ))}
      <G transform="translate(96 520)">
        <Ellipse cx={0} cy={62} rx={40} ry={7} fill="#2C7C43" />
        <Path d="M-14 60l4 -26h20l4 26z" fill="#2F5DA8" />
        <Rect x={-18} y={0} width={36} height={40} rx={14} fill="#FFB84D" />
        <Circle cx={0} cy={-16} r={18} fill="#FFD9B8" />
        <Path d="M-19 -16a19 19 0 0 1 38 0q-10 -9 -19 -8q-9 -1 -19 8z" fill="#3B2A20" />
        <Circle cx={-6} cy={-13} r={2.3} fill="#3B2A20" />
        <Circle cx={7} cy={-13} r={2.3} fill="#3B2A20" />
        <Path d="M-5 -6q6 6 11 0" stroke="#3B2A20" strokeWidth={2.4} fill="none" strokeLinecap="round" />
        <Path d="M14 10l22 8" stroke="#FFD9B8" strokeWidth={9} strokeLinecap="round" />
        <Path d="M36 2h24l3 26h-30z" fill="#F2545B" />
        <Path d="M36 6q-14 2 -8 18" stroke="#F2545B" strokeWidth={4} fill="none" />
        <Path d="M60 22L80 4" stroke="#F2545B" strokeWidth={6} strokeLinecap="round" />
        <Path d="M74 -2l12 11" stroke="#F2545B" strokeWidth={5} strokeLinecap="round" />
      </G>
    </Svg>
  );
});

export function ReelPromoPage({ height, topPad, active }: { height: number; topPad: number; /** 正在畫面上：果實長出來、水滴落下；滑走就停。 */ active: boolean }) {
  const big = useModeProfile().bigNav;
  const k = big ? 1.18 : 1;
  const win = useWindowDimensions().width;
  const [w, setW] = useState(win);
  const [still, setStill] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => alive && setStill(!!v)).catch(() => undefined);
    return () => void (alive = false);
  }, []);

  // 版面：標題在 logo 下方；樹根踩在山丘上；按鈕在山丘裡。樹的大小＝寬、高都放得下的最大比例。
  const btnH = Math.round(54 * k);
  const footer = btnH + 34 + 12; // 按鈕＋「往上滑」＋留白
  const titleTop = topPad + 78;
  const avail = height - titleTop - 46 * k - footer * 0.6;
  const s = Math.max(0.5, Math.min(w / W, avail / (BASE - TOP + 58), 1.7));
  const tk = Math.min(1.45, Math.max(0.85, s)) * k;
  const hillH = footer + 96 * s;
  const rootY = height - hillH * 0.6; // 樹根的位置
  const sceneW = W * s;
  const left = (w - sceneW) / 2;
  const sceneTop = rootY - (BASE - TOP) * s;
  // 長手機樹比較矮、上面空：標題往下移到「logo 與樹」的中間。
  const titleY = Math.max(titleTop, Math.round((titleTop + sceneTop - 58 * tk) / 2));

  // 動畫：t＝一直循環（果實輕輕搖、水滴、雲）；grow＝每次滑到這一頁，果實一顆一顆長出來。
  const t = useRef(new Animated.Value(0)).current;
  const grow = useRef(FRUITS.map(() => new Animated.Value(0))).current;
  useEffect(() => {
    if (still || !active) {
      t.stopAnimation();
      grow.forEach((g) => (g.stopAnimation(), g.setValue(still ? 1 : 0)));
      return;
    }
    t.setValue(0);
    const loop = Animated.loop(Animated.timing(t, { toValue: 1, duration: 3600, easing: Easing.linear, useNativeDriver: NATIVE }));
    const pop = Animated.stagger(140, grow.map((g) => Animated.spring(g, { toValue: 1, friction: 5, tension: 70, useNativeDriver: NATIVE })));
    loop.start();
    pop.start();
    return () => (loop.stop(), pop.stop());
  }, [active, still, t, grow]);
  const wave = (phase: number, amp: number, unit = "") => t.interpolate({ inputRange: WAVE, outputRange: WAVE.map((x) => `${(Math.sin((x + phase) * Math.PI * 2) * amp).toFixed(2)}${unit}`) as never });

  return (
    <View onLayout={(e) => setW(Math.floor(e.nativeEvent.layout.width))} style={{ height, overflow: "hidden", backgroundColor: "#BFE8F7" }}>
      <Svg pointerEvents="none" width="100%" height="100%" style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 1 1">
        <Defs>
          <LinearGradient id="reelPromoSky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#BFE8F7" />
            <Stop offset="0.7" stopColor="#EAF7E1" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="1" height="1" fill="url(#reelPromoSky)" />
      </Svg>
      {/* 太陽、雲 */}
      <View pointerEvents="none" style={{ position: "absolute", left: left + 278 * s, top: sceneTop - 6 * s, width: 120 * s, height: 120 * s, borderRadius: 60 * s, backgroundColor: "rgba(255,215,94,0.28)", alignItems: "center", justifyContent: "center" }}>
        <View style={{ width: 84 * s, height: 84 * s, borderRadius: 42 * s, backgroundColor: "#FFD75E" }} />
      </View>
      <Animated.View pointerEvents="none" style={{ position: "absolute", left: left + 24 * s, top: sceneTop + 2 * s, transform: [{ translateX: wave(0, 5 * s) }] }}>
        <Svg width={90 * s} height={36 * s} viewBox="24 162 90 36">
          <Path d="M28 196q4 -24 28 -20q12 -22 34 -8q24 -2 22 28z" fill="#FFFFFF" opacity={0.9} />
        </Svg>
      </Animated.View>
      {/* 山丘：永遠鋪滿寬度、貼底 */}
      <Svg pointerEvents="none" width="100%" height={hillH} style={styles.bottom} preserveAspectRatio="none" viewBox="0 500 390 200">
        <Path d="M0 560Q110 500 215 545T390 525V700H0Z" fill="#7CC576" />
        <Path d="M0 600Q130 545 250 590T390 575V700H0Z" fill="#3E9B57" />
      </Svg>
      <View pointerEvents="none" style={{ position: "absolute", left, top: sceneTop, width: sceneW, height: (BASE - TOP + 12) * s }}>
        <Tree width={sceneW} height={(BASE - TOP + 12) * s} />
        {still
          ? null
          : DROPS.map((d) => (
              <Animated.View
                key={d.x}
                style={{
                  position: "absolute",
                  left: (d.x - 3) * s,
                  top: (530 - TOP) * s,
                  width: 6 * s,
                  height: 8 * s,
                  borderRadius: 4 * s,
                  backgroundColor: "#2F9BEF",
                  opacity: t.interpolate({ inputRange: WAVE, outputRange: WAVE.map((x) => ((x * 3 + d.d) % 1 > 0.85 ? 0 : 1)) }),
                  transform: [{ translateY: t.interpolate({ inputRange: WAVE, outputRange: WAVE.map((x) => ((x * 3 + d.d) % 1) * 52 * s) }) }],
                }}
              />
            ))}
        {FRUITS.map((f, i) => {
          const r = f.r * (big ? 1.14 : 1) * s;
          const hang = r + 22 * s; // 繞著果梗頂端搖
          return (
            <Animated.View
              key={f.label}
              style={{
                position: "absolute",
                left: f.x * s - r,
                top: (f.y - TOP) * s - r,
                width: r * 2,
                height: r * 2,
                borderRadius: r,
                backgroundColor: f.color,
                alignItems: "center",
                justifyContent: "center",
                transform: [{ translateY: -hang }, { rotate: still ? "0deg" : wave(i / FRUITS.length, 4, "deg") }, { scale: grow[i]! }, { translateY: hang }],
              }}
            >
              <View style={{ position: "absolute", left: r * 0.36, top: r * 0.26, width: r * 0.5, height: r * 0.24, borderRadius: r * 0.12, backgroundColor: "rgba(255,255,255,0.5)", transform: [{ rotate: "-32deg" }] }} />
              <Ionicons name={f.icon} size={(r * 0.8) / iconScale()} color="#FFFFFF" style={{ marginTop: r * 0.06 }} />
              <Text {...NO_SCALE} style={{ color: "#FFFFFF", fontWeight: "700", fontSize: r * (f.label.length > 3 ? 0.37 : 0.42), lineHeight: r * 0.54 }}>
                {f.label}
              </Text>
            </Animated.View>
          );
        })}
      </View>
      <Text {...NO_SCALE} accessibilityRole="header" numberOfLines={1} style={{ position: "absolute", left: 0, right: 0, top: titleY, textAlign: "center", color: INK, fontWeight: "900", fontSize: 34 * tk, lineHeight: 44 * tk }}>
        登入，開始長大
      </Text>
      <View style={[styles.bottom, { alignItems: "center", paddingBottom: 10 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="免費登入或註冊" onPress={() => openTab({ pathname: "/me", params: { next: "/" } })} style={({ pressed }) => [styles.btn, { height: btnH, borderRadius: btnH / 2, opacity: pressed ? 0.85 : 1 }]}>
          <Text {...NO_SCALE} style={{ color: "#FFFFFF", fontWeight: "900", fontSize: 21 * k }}>
            免費登入
          </Text>
          <Ionicons name="arrow-forward" size={(22 * k) / iconScale()} color="#FFFFFF" />
        </Pressable>
        <View style={styles.hint}>
          <Ionicons name="chevron-up" size={(16 * k) / iconScale()} color="#FFFFFF" />
          <Text {...NO_SCALE} style={{ color: "#FFFFFF", fontWeight: "700", fontSize: 13 * k, lineHeight: 18 * k }}>
            往上滑繼續看
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bottom: { position: "absolute", left: 0, right: 0, bottom: 0 },
  btn: { width: "76%", maxWidth: 380, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: GREEN },
  hint: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 6 },
});
