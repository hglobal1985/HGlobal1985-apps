/**
 * 「美國總部亞達城」風格的各國國旗（杜杜龍 2026-12-02）：放在交誼廳兩側，每個國家一面，隨風自然飄動。
 * 飄揚做法（不用濾鏡、不切條，旗面完整一整塊）：旗以旗桿那一側為軸，隨風「翻動」——
 * 左右轉動（rotateY，旗面一下迎風一下側過去）＋ 上下微微歪斜（skewY）＋ 寬度一縮一放（scaleX）＋ 整面輕輕上下浮動，
 * 旗面上疊一層柔和的明暗，側過去時變暗、迎風時變亮。每面旗的風相位不同，所以不會整排同步。
 * 手機 App：全部國旗共用一個「風」的時鐘（native driver）。**網頁版：用 CSS 動畫（瀏覽器自己用 GPU 跑）**——網頁版的 Animated 沒有 native driver，
 * 會退回 JS 逐格計算，61 面旗一起飄會把畫面卡死（杜杜龍回報「國旗不會動」的原因之一），所以網頁版一定要走 CSS。旗是裝飾、動作小，所以**不跟著系統「減少動態效果」停止**。
 */
import { useEffect, useMemo } from "react";
import { Animated, Easing, Platform, Text, View } from "react-native";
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
      windLoop = Animated.loop(Animated.timing(wind, { toValue: 1, duration: 2400, easing: Easing.linear, useNativeDriver: true }));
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

const KEYS = Array.from({ length: 17 }, (_, i) => i / 16);
const shadeXml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 60" preserveAspectRatio="none"><defs><linearGradient id="s" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#101030" stop-opacity=".0"/><stop offset=".35" stop-color="#101030" stop-opacity=".18"/><stop offset=".6" stop-color="#ffffff" stop-opacity=".14"/><stop offset="1" stop-color="#101030" stop-opacity=".3"/></linearGradient></defs><rect width="100" height="60" fill="url(#s)"/></svg>`;

/** 網頁版的 CSS 關鍵影格：旗面左右翻動、歪斜、一縮一放、輕輕上下浮動。 */
const WEB_KEYS: Record<string, { transform: string }> = Object.fromEntries(
  Array.from({ length: 13 }, (_, i) => {
    const t = i / 12;
    const th = Math.PI * 2 * t;
    return [`${Math.round(t * 100)}%`, { transform: `perspective(520px) translateY(${(Math.sin(th + 0.6) * 2.2).toFixed(2)}px) rotateY(${(Math.sin(th) * 24 + Math.sin(th * 2.3) * 6).toFixed(2)}deg) skewY(${(Math.sin(th + 1.1) * 5).toFixed(2)}deg) scaleX(${(0.93 + 0.07 * Math.cos(th)).toFixed(3)})` }];
  }),
);
const WEB_SHADE: Record<string, { opacity: number }> = Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`${Math.round((i / 12) * 100)}%`, { opacity: 0.35 + 0.65 * Math.max(0, Math.sin(Math.PI * 2 * (i / 12))) }]));

/** 一面隨風飄動的國旗（3:2，旗桿在左邊）。 */
export function WavingFlag({ market, width, phase = 0 }: { market: Market; width: number; phase?: number }) {
  if (Platform.OS === "web") return <WebFlag market={market} width={width} phase={phase} />;
  return <NativeFlag market={market} width={width} phase={phase} />;
}

function WebFlag({ market, width, phase }: { market: Market; width: number; phase: number }) {
  const height = Math.round((width * 2) / 3);
  const delay = `${(-(phase * 0.173 * 2.4) % 2.4).toFixed(2)}s`;
  return (
    <View
      style={
        {
          width,
          height,
          borderWidth: 2,
          borderColor: "#4a3a5a",
          borderTopRightRadius: 4,
          borderBottomRightRadius: 3,
          overflow: "hidden",
          backgroundColor: "#fff",
          transformOrigin: "left center",
          animationKeyframes: WEB_KEYS,
          animationDuration: "2.4s",
          animationDelay: delay,
          animationIterationCount: "infinite",
          animationTimingFunction: "linear",
          willChange: "transform",
        } as object
      }
    >
      <SvgXml xml={market.svg} width={width - 4} height={height - 4} preserveAspectRatio="none" />
      <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, animationKeyframes: WEB_SHADE, animationDuration: "2.4s", animationDelay: delay, animationIterationCount: "infinite", animationTimingFunction: "linear" } as object}>
        <SvgXml xml={shadeXml} width={width} height={height} preserveAspectRatio="none" />
      </View>
    </View>
  );
}

function NativeFlag({ market, width, phase }: { market: Market; width: number; phase: number }) {
  const clock = useWind();
  const height = Math.round((width * 2) / 3);
  const tf = useMemo(() => {
    const th = (t: number) => Math.PI * 2 * (t + phase * 0.173);
    return {
      rotateY: clock.interpolate({ inputRange: KEYS, outputRange: KEYS.map((t) => `${(Math.sin(th(t)) * 24 + Math.sin(th(t) * 2.3) * 6).toFixed(2)}deg`) }),
      skewY: clock.interpolate({ inputRange: KEYS, outputRange: KEYS.map((t) => `${(Math.sin(th(t) + 1.1) * 5).toFixed(2)}deg`) }),
      scaleX: clock.interpolate({ inputRange: KEYS, outputRange: KEYS.map((t) => 0.93 + 0.07 * Math.cos(th(t))) }),
      lift: clock.interpolate({ inputRange: KEYS, outputRange: KEYS.map((t) => Math.sin(th(t) + 0.6) * height * 0.035) }),
      shade: clock.interpolate({ inputRange: KEYS, outputRange: KEYS.map((t) => 0.35 + 0.65 * Math.max(0, Math.sin(th(t)))) }),
    };
  }, [clock, phase, height]);
  return (
    <Animated.View
      style={[
        { width, height, borderWidth: 2, borderColor: "#4a3a5a", borderTopRightRadius: 4, borderBottomRightRadius: 3, overflow: "hidden", backgroundColor: "#fff" },
        { transform: [{ perspective: 520 }, { translateY: tf.lift }, { rotateY: tf.rotateY }, { skewY: tf.skewY }, { scaleX: tf.scaleX }], transformOrigin: "left center" } as object,
      ]}
    >
      <SvgXml xml={market.svg} width={width - 4} height={height - 4} preserveAspectRatio="none" />
      <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, opacity: tf.shade }}>
        <SvgXml xml={shadeXml} width={width} height={height} preserveAspectRatio="none" />
      </Animated.View>
    </Animated.View>
  );
}

const tap = (m: Market) => flash(m.name, "安麗市場");

/**
 * 交誼廳兩側的國旗長廊（杜杜龍 2026-12-02；照他給的照片：一整排旗桿由近到遠）：左右各一排旗桿，由畫面下方往中間上方一路縮小，
 * 全部 61 國一國一面都看得到、每面都在飄；最近、最大的是美國（左）、台灣（右），接著中國，其餘依序排開（單數在左、雙數在右）。點旗看國名。
 * area＝可以放旗的區域（寬高），旗桿底部沿著兩條斜線排。
 */
export function FlagLines({ width, height }: { width: number; height: number }) {
  const left = AMWAY_MARKETS.filter((_, i) => i % 2 === 0);
  const right = AMWAY_MARKETS.filter((_, i) => i % 2 === 1);
  const side = (list: Market[], dir: 1 | -1) => {
    const n = list.length;
    // 近大遠小：旗桿間距跟旗的大小成正比（累加後正規化），這樣整排的疊合程度一致、像照片裡由近到遠的一排
    const ks = list.map((_, i) => 1 - Math.pow(i / Math.max(1, n - 1), 0.6) * 0.82);
    const total = ks.reduce((a, b) => a + b, 0);
    let acc = 0;
    return list.map((m, i) => {
      const k = ks[i];
      const P = acc / total;
      acc += k;
      const x0 = dir === 1 ? 6 : width - 92;
      const x1 = dir === 1 ? width * 0.4 : width * 0.58;
      const px = x0 + (x1 - x0) * P;
      const baseY = height * 0.97 - P * height * 0.66;
      const poleH = 150 * k;
      const fw = Math.max(14, Math.round(70 * k));
      return { m, i, px, baseY, poleH, fw, k };
    });
  };
  const draw = (items: ReturnType<typeof side>, dir: 1 | -1) =>
    // 遠的先畫（在後面），近的後畫（蓋在前面）
    [...items].reverse().map(({ m, i, px, baseY, poleH, fw, k }) => {
      const flagLeft = px + 2;
      return (
        <View key={m.code} style={{ position: "absolute", left: 0, top: 0 }} pointerEvents="box-none">
          <View pointerEvents="none" style={{ position: "absolute", left: px - 2, top: baseY - poleH, width: Math.max(3, 5 * k), height: poleH, borderRadius: 3, backgroundColor: "#d9dee6", borderWidth: Math.max(1, 2 * k), borderColor: "#4a3a5a" }} />
          <View pointerEvents="none" style={{ position: "absolute", left: px - 2 - 3 * k, top: baseY - poleH - 6 * k, width: 10 * k, height: 10 * k, borderRadius: 6 * k, backgroundColor: "#ffc928", borderWidth: Math.max(1, 1.6 * k), borderColor: "#4a3a5a" }} />
          <Squish onPress={() => tap(m)} accessibilityRole="button" accessibilityLabel={`${m.name}國旗`} style={{ position: "absolute", left: flagLeft, top: baseY - poleH + 2 * k }}>
            <WavingFlag market={m} width={fw} phase={i * 2 + (dir === 1 ? 0 : 1)} />
          </Squish>
          {i < 3 ? (
            <View pointerEvents="none" style={{ position: "absolute", left: Math.max(2, px - 18), top: baseY + 4, width: 60, alignItems: "center", backgroundColor: i === 0 ? "#ffd23f" : "#fffdf0", borderWidth: 2, borderColor: "#4a3a5a", borderRadius: 9, paddingVertical: 0 }}>
              <Text numberOfLines={1} style={{ fontWeight: "900", fontSize: 12, color: "#4a3a5a" }}>{m.name}</Text>
            </View>
          ) : null}
        </View>
      );
    });
  return (
    <View style={{ width, height }} pointerEvents="box-none">
      {draw(side(left, 1), 1)}
      {draw(side(right, -1), -1)}
    </View>
  );
}
