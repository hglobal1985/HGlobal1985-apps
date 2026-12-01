/**
 * 「美國總部亞達城」風格的各國國旗（杜杜龍 2026-12-02）：放在交誼廳裡，每個國家一面，會飄揚。
 * 飄揚做法（不用濾鏡、不加動畫函式庫）：整面國旗共用一個「風」的時鐘（0→1 循環），每面旗依自己的相位：
 * ①以旗桿那一側為軸左右翻轉（rotateY，產生布料被風吹的收縮感）②上下微微歪斜（skewY）③一道一道的明暗波紋由旗桿往旗尾移動。
 * 使用者開了系統「減少動態效果」就變成靜止的旗。動畫都用 native driver，所以 60 幾面旗一起飄也不卡。
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, ScrollView, Text, View } from "react-native";
import { SvgXml } from "react-native-svg";
import { AMWAY_MARKETS, type Market } from "./ada-flag-data";
import { useReduceMotion } from "./anim";
import { Squish } from "./fx";
import { flash } from "@/kit";

/** 共用的風：第一面旗出現時開始跑，全部離開畫面就停。 */
const wind = new Animated.Value(0);
let windUsers = 0;
let windLoop: Animated.CompositeAnimation | null = null;
function useWind(): Animated.Value {
  const reduce = useReduceMotion();
  useEffect(() => {
    if (reduce) return;
    windUsers += 1;
    if (!windLoop) {
      windLoop = Animated.loop(Animated.timing(wind, { toValue: 1, duration: 2800, easing: Easing.linear, useNativeDriver: true }));
      windLoop.start();
    }
    return () => {
      windUsers -= 1;
      if (windUsers <= 0 && windLoop) {
        windLoop.stop();
        windLoop = null;
        wind.setValue(0);
      }
    };
  }, [reduce]);
  return wind;
}

/** 一個週期內 5 個關鍵點（0、¼、½、¾、1）的數值，依相位轉動，讓每面旗的波不同步。 */
const shift = (base: number[], phase: number): number[] => {
  const n = base.length - 1;
  const rot = base.slice(0, n);
  const k = phase % n;
  const out = rot.map((_, i) => rot[(i + k) % n]);
  return [...out, out[0]];
};
const ROT = [0, 16, 0, -16, 0];
const SKEW = [-3, 0, 3, 0, -3];

/** 明暗波紋（旗面上的陰影條）：寬度是旗寬的兩倍、週期＝旗寬，由旗桿往旗尾平移一個週期就能無縫循環。 */
const rippleXml = (() => {
  const stops: string[] = [];
  const steps = 8; // 每個週期 8 段
  for (let p = 0; p < 2; p += 1) {
    for (let i = 0; i < steps; i += 1) {
      const off = (p * steps + i) / (steps * 2);
      const a = Math.max(0, Math.sin((i / steps) * Math.PI * 2)) * 0.26;
      const b = Math.max(0, -Math.sin((i / steps) * Math.PI * 2)) * 0.2;
      stops.push(`<stop offset="${off}" stop-color="${a >= b ? "#1b1b3a" : "#ffffff"}" stop-opacity="${Math.max(a, b).toFixed(3)}"/>`);
    }
  }
  stops.push(`<stop offset="1" stop-color="#1b1b3a" stop-opacity="0"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100" preserveAspectRatio="none"><defs><linearGradient id="r" x1="0" y1="0" x2="1" y2="0">${stops.join("")}</linearGradient></defs><rect width="200" height="100" fill="url(#r)"/></svg>`;
})();

/** 一面會飄的國旗（3:2）。 */
export function WavingFlag({ market, width, phase = 0 }: { market: Market; width: number; phase?: number }) {
  const clock = useWind();
  const reduce = useReduceMotion();
  const height = Math.round((width * 2) / 3);
  const tf = useMemo(() => {
    const input = [0, 0.25, 0.5, 0.75, 1];
    return {
      rotateY: clock.interpolate({ inputRange: input, outputRange: shift(ROT, phase).map((d) => `${d}deg`) }),
      skewY: clock.interpolate({ inputRange: input, outputRange: shift(SKEW, phase + 1).map((d) => `${d}deg`) }),
      slide: clock.interpolate({ inputRange: [0, 1], outputRange: [0, -width] }),
    };
  }, [clock, phase, width]);
  return (
    <Animated.View
      style={[
        { width, height, borderWidth: 2, borderColor: "#4a3a5a", borderTopRightRadius: 5, borderBottomRightRadius: 3, overflow: "hidden", backgroundColor: "#fff" },
        reduce ? null : ({ transform: [{ perspective: 420 }, { rotateY: tf.rotateY }, { skewY: tf.skewY }], transformOrigin: "left center" } as object),
      ]}
    >
      <SvgXml xml={market.svg} width={width - 4} height={height - 4} preserveAspectRatio="none" />
      {reduce ? null : (
        <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width: width * 2, height, transform: [{ translateX: tf.slide }] }}>
          <SvgXml xml={rippleXml} width={width * 2} height={height} preserveAspectRatio="none" />
        </Animated.View>
      )}
    </Animated.View>
  );
}

/** 旗桿＋旗：桿頂有金色小球，旗從桿上緣往右飄。 */
export function PoleFlag({ market, width, phase, onPress }: { market: Market; width: number; phase: number; onPress?: () => void }) {
  const h = Math.round((width * 2) / 3);
  return (
    <Squish onPress={onPress} accessibilityRole="button" accessibilityLabel={`${market.name}國旗`}>
      <View style={{ width: width + 10, alignItems: "flex-start" }}>
        <View style={{ height: h + 30, width: width + 10 }}>
          <View style={{ position: "absolute", left: 1, top: 6, bottom: 0, width: 5, borderRadius: 3, backgroundColor: "#d9dee6", borderWidth: 2, borderColor: "#4a3a5a" }} />
          <View style={{ position: "absolute", left: -1, top: 0, width: 11, height: 11, borderRadius: 6, backgroundColor: "#ffc928", borderWidth: 2, borderColor: "#4a3a5a" }} />
          <View style={{ position: "absolute", left: 8, top: 8 }}>
            <WavingFlag market={market} width={width} phase={phase} />
          </View>
        </View>
      </View>
    </Squish>
  );
}

const tap = (m: Market) => flash(m.name, "安麗市場");

/**
 * 交誼廳的「國旗」分頁：安麗全球市場，一國一面；前三面是美國、台灣、中國（杜杜龍指定的順序），其餘依地區排列。
 * 可以手動左右滑動（手機用手指滑、電腦用兩側的 ‹ › 按鈕或滑鼠拖曳／橫向捲動），點旗會跳出國名。
 * 整條長廊每一國只出現一次。
 */
export function FlagHall({ width: fallback }: { width: number }) {
  const [measured, setMeasured] = useState(0);
  const width = measured || fallback;
  const ref = useRef<{ scrollTo: (o: { x: number; animated?: boolean }) => void } | null>(null);
  const x = useRef(0);
  const step = Math.max(160, width * 0.8);
  const go = (dir: number) => ref.current?.scrollTo({ x: Math.max(0, x.current + dir * step), animated: true });
  const flagW = (i: number) => (i < 3 ? 132 : 96);
  const arrow = (label: string, onPress: () => void, side: "left" | "right") => (
    <Squish onPress={onPress} accessibilityRole="button" accessibilityLabel={side === "left" ? "往左看" : "往右看"} style={{ position: "absolute", [side]: 2, top: 70, zIndex: 3 }}>
      <View style={{ width: 38, height: 44, alignItems: "center", justifyContent: "center", backgroundColor: "#fffdf0", borderWidth: 3, borderColor: "#4a3a5a", borderRadius: 14 }}>
        <Text style={{ fontSize: 26, fontWeight: "900", color: "#4a3a5a", marginTop: -3 }}>{label}</Text>
      </View>
    </Squish>
  );
  return (
    <View style={{ gap: 10 }} onLayout={(e) => setMeasured(Math.floor(e.nativeEvent.layout.width))}>
      <Text style={{ fontWeight: "800", color: "#7a6a8a", fontSize: 13, textAlign: "center" }}>{`安麗全球市場 ${AMWAY_MARKETS.length} 國・左右滑動看全部・點旗看國名`}</Text>
      <View style={{ backgroundColor: "#fff2b8", borderWidth: 3, borderColor: "#4a3a5a", borderTopLeftRadius: 22, borderTopRightRadius: 10, borderBottomRightRadius: 20, borderBottomLeftRadius: 10, paddingVertical: 12 }}>
        <ScrollView ref={ref as never} horizontal showsHorizontalScrollIndicator onScroll={(e) => (x.current = e.nativeEvent.contentOffset.x)} scrollEventThrottle={32} contentContainerStyle={{ paddingHorizontal: 12, gap: 16, alignItems: "flex-end" }}>
          {AMWAY_MARKETS.map((m, i) => (
            <View key={m.code} style={{ alignItems: "center", gap: 4 }}>
              <PoleFlag market={m} width={flagW(i)} phase={i} onPress={() => tap(m)} />
              <View style={{ backgroundColor: i < 3 ? "#ffd23f" : "#fffdf0", borderWidth: 2.5, borderColor: "#4a3a5a", borderRadius: 10, paddingHorizontal: 9, paddingVertical: 1 }}>
                <Text numberOfLines={1} style={{ fontWeight: "900", fontSize: i < 3 ? 15 : 13, color: "#4a3a5a" }}>{i < 3 ? `${i + 1}　${m.name}` : m.name}</Text>
              </View>
            </View>
          ))}
        </ScrollView>
        {arrow("‹", () => go(-1), "left")}
        {arrow("›", () => go(1), "right")}
      </View>
    </View>
  );
}
