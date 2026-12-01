/**
 * 「美國總部亞達城」風格的各國國旗（杜杜龍 2026-12-02）：放在交誼廳裡，每個國家一面，會飄揚。
 * 飄揚做法（不用濾鏡、不加動畫函式庫）：國旗切成 8 條直條，每一條上下起伏、起伏的時間錯開，
 * 就像波浪從旗桿那一側往旗尾傳過去；越靠旗尾起伏越大，並有明暗波紋。全部國旗共用一個「風」的時鐘（native driver），
 * 所以多面旗一起飄也不卡。國旗是裝飾，動作很小，所以**不跟著系統「減少動態效果」停止**（杜杜龍明確要求要飄）。
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, FlatList, Text, View } from "react-native";
import { SvgXml } from "react-native-svg";
import { AMWAY_MARKETS, type Market } from "./ada-flag-data";
import { Squish } from "./fx";
import { flash } from "@/kit";

/** 共用的風：第一面旗出現時開始跑，全部離開畫面就停。 */
const wind = new Animated.Value(0);
let windUsers = 0;
let windLoop: Animated.CompositeAnimation | null = null;
function useWind(): Animated.Value {
  useEffect(() => {
    windUsers += 1;
    if (!windLoop) {
      windLoop = Animated.loop(Animated.timing(wind, { toValue: 1, duration: 2600, easing: Easing.linear, useNativeDriver: true }));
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
  }, []);
  return wind;
}

const SLICES = 8;
const KEYS = Array.from({ length: 13 }, (_, i) => i / 12);

/** 一面會飄的國旗（3:2）。 */
export function WavingFlag({ market, width, phase = 0 }: { market: Market; width: number; phase?: number }) {
  const clock = useWind();
  const height = Math.round((width * 2) / 3);
  const sw = width / SLICES;
  const amp = Math.max(2, height * 0.07);
  const slices = useMemo(
    () =>
      Array.from({ length: SLICES }, (_, i) => {
        const a = amp * (0.25 + (0.75 * i) / (SLICES - 1));
        const wave = (t: number) => Math.sin(Math.PI * 2 * (t - i * 0.1 - phase * 0.13));
        return {
          y: clock.interpolate({ inputRange: KEYS, outputRange: KEYS.map((t) => wave(t) * a) }),
          shade: clock.interpolate({ inputRange: KEYS, outputRange: KEYS.map((t) => Math.max(0, -Math.cos(Math.PI * 2 * (t - i * 0.1 - phase * 0.13))) * 0.22) }),
        };
      }),
    [clock, amp, phase],
  );
  return (
    <View style={{ width, height: height + amp * 2, paddingTop: amp }}>
      {slices.map((sl, i) => (
        <Animated.View
          key={i}
          style={{
            position: "absolute",
            left: i * sw,
            top: amp,
            width: sw + 0.6,
            height,
            overflow: "hidden",
            borderTopWidth: 2,
            borderBottomWidth: 2,
            borderLeftWidth: i === 0 ? 2 : 0,
            borderRightWidth: i === SLICES - 1 ? 2 : 0,
            borderColor: "#4a3a5a",
            backgroundColor: "#fff",
            transform: [{ translateY: sl.y }],
          }}
        >
          <View style={{ position: "absolute", left: -i * sw, top: 0 }}>
            <SvgXml xml={market.svg} width={width} height={height} preserveAspectRatio="none" />
          </View>
          <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, backgroundColor: "#1b1b3a", opacity: sl.shade }} />
        </Animated.View>
      ))}
    </View>
  );
}

/** 旗桿＋旗：桿頂有金色小球，旗從桿上緣往右飄。 */
export function PoleFlag({ market, width, phase, onPress }: { market: Market; width: number; phase: number; onPress?: () => void }) {
  const h = Math.round((width * 2) / 3);
  const amp = Math.max(2, h * 0.07);
  return (
    <Squish onPress={onPress} accessibilityRole="button" accessibilityLabel={`${market.name}國旗`}>
      <View style={{ width: width + 12, height: h + amp * 2 + 34 }}>
        <View style={{ position: "absolute", left: 1, top: 6, bottom: 0, width: 5, borderRadius: 3, backgroundColor: "#d9dee6", borderWidth: 2, borderColor: "#4a3a5a" }} />
        <View style={{ position: "absolute", left: -1, top: 0, width: 11, height: 11, borderRadius: 6, backgroundColor: "#ffc928", borderWidth: 2, borderColor: "#4a3a5a" }} />
        <View style={{ position: "absolute", left: 8, top: 8 }}>
          <WavingFlag market={market} width={width} phase={phase} />
        </View>
      </View>
    </Squish>
  );
}

const tap = (m: Market) => flash(m.name, "安麗市場");

/**
 * 國旗長廊：安麗全球市場，一國一面；前三面是美國、台灣、中國（杜杜龍指定的順序），其餘依地區排列。
 * 可以手動左右滑動（手機用手指滑、電腦用兩側的 ‹ › 按鈕），點旗會跳出國名。用 FlatList，只畫看得到附近的旗，滑到哪畫到哪。
 */
export function FlagHall({ width: fallback }: { width: number }) {
  const [measured, setMeasured] = useState(0);
  const width = measured || fallback;
  const ref = useRef<FlatList<Market>>(null);
  const x = useRef(0);
  const step = Math.max(160, width * 0.8);
  const go = (dir: number) => ref.current?.scrollToOffset({ offset: Math.max(0, x.current + dir * step), animated: true });
  const flagW = (i: number) => (i < 3 ? 124 : 96);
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
        <FlatList
          ref={ref}
          horizontal
          data={AMWAY_MARKETS}
          keyExtractor={(m) => m.code}
          initialNumToRender={5}
          windowSize={5}
          maxToRenderPerBatch={4}
          showsHorizontalScrollIndicator
          scrollEventThrottle={32}
          onScroll={(e) => (x.current = e.nativeEvent.contentOffset.x)}
          contentContainerStyle={{ paddingHorizontal: 12, gap: 16, alignItems: "flex-end" }}
          renderItem={({ item: m, index: i }) => (
            <View style={{ alignItems: "center", gap: 4 }}>
              <PoleFlag market={m} width={flagW(i)} phase={i} onPress={() => tap(m)} />
              <View style={{ backgroundColor: i < 3 ? "#ffd23f" : "#fffdf0", borderWidth: 2.5, borderColor: "#4a3a5a", borderRadius: 10, paddingHorizontal: 9, paddingVertical: 1 }}>
                <Text numberOfLines={1} style={{ fontWeight: "900", fontSize: i < 3 ? 15 : 13, color: "#4a3a5a" }}>{i < 3 ? `${i + 1}　${m.name}` : m.name}</Text>
              </View>
            </View>
          )}
        />
        {arrow("‹", () => go(-1), "left")}
        {arrow("›", () => go(1), "right")}
      </View>
    </View>
  );
}
