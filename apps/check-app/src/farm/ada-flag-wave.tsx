/**
 * 國旗「布料飄揚」元件（不含國旗資料：首頁只要台灣一面，不必把 61 國的圖一起下載；各國資料在 ada-flag-data.ts，只有交誼廳會載入）。
 * 「美國總部亞達城」風格的各國國旗（杜杜龍 2026-12-02）：放在交誼廳兩側，每個國家一面，隨風自然飄動。
 * 飄揚做法（不用濾鏡、不切條，旗面完整一整塊）：旗以旗桿那一側為軸，隨風「翻動」——
 * 左右轉動（rotateY，旗面一下迎風一下側過去）＋ 上下微微歪斜（skewY）＋ 寬度一縮一放（scaleX）＋ 整面輕輕上下浮動，
 * 旗面上疊一層柔和的明暗，側過去時變暗、迎風時變亮。每面旗的風相位不同，所以不會整排同步。
 * 手機 App：全部國旗共用一個「風」的時鐘（native driver）。**網頁版：用 CSS 動畫（瀏覽器自己用 GPU 跑）**——網頁版的 Animated 沒有 native driver，
 * 會退回 JS 逐格計算，61 面旗一起飄會把畫面卡死（杜杜龍回報「國旗不會動」的原因之一），所以網頁版一定要走 CSS。旗是裝飾、動作小，所以**不跟著系統「減少動態效果」停止**。
 */
import { memo, useEffect, useMemo } from "react";
import { Animated, Easing, Platform, View } from "react-native";
import { SvgXml } from "react-native-svg";
import type { Market } from "./ada-flag-data";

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

/**
 * 柔軟布料的飄揚（杜杜龍 2026-12-02）：旗面切成 5～10 條細直條，每條上下浮動的相位順著旗面「從旗桿傳到旗尾」，
 * 靠旗桿的地方幾乎不動、愈到旗尾起伏愈大，像布被風吹出一道道波浪；每條再疊一層明暗，波峰亮、波谷暗，更像有皺褶的布。
 * 起伏用「自己高度的百分比」，所以所有大小的旗共用同一份關鍵影格。
 */
const stripCount = (w: number) => (w >= 56 ? 8 : w >= 34 ? 5 : 4);
const WAVE_K = 3.6; // 旗面上一個波長佔多少弧度
const waveY = (u: number, t: number) => {
  const ph = Math.PI * 2 * t - u * WAVE_K;
  return (Math.sin(ph) * 7 + Math.sin(ph * 2.1 + 1) * 1.6) * Math.pow(u, 1.15); // 單位：旗高的 %
};
const waveShade = (u: number, t: number) => 0.08 + 0.2 * Math.max(0, -Math.cos(Math.PI * 2 * t - u * WAVE_K)) * (0.4 + u);
/**
 * 網頁版的關鍵影格自己寫進一個 <style>（名稱 hgm＝移動、hgs＝明暗）。
 * 不用 react-native-web 的 animationKeyframes：它放在一般（inline）樣式裡會被默默丟掉，動畫名稱變成 none，旗面根本不會動（2026-12-02 實測發現，舊版國旗在網頁也沒動）。
 */
const webMade = new Set<string>();
function webKeys(n: number, i: number): { move: string; shade: string } {
  const key = `${n}_${i}`;
  if (!webMade.has(key) && typeof document !== "undefined") {
    webMade.add(key);
    const u = (i + 0.5) / n;
    const frames = Array.from({ length: 17 }, (_, j) => j / 16);
    const mv = frames.map((t) => `${Math.round(t * 100)}%{transform:translateY(${waveY(u, t).toFixed(2)}%)}`).join("");
    const sh = frames.map((t) => `${Math.round(t * 100)}%{opacity:${waveShade(u, t).toFixed(3)}}`).join("");
    let el = document.getElementById("hg-flag-kf");
    if (!el) {
      el = document.createElement("style");
      el.id = "hg-flag-kf";
      document.head.appendChild(el);
    }
    el.appendChild(document.createTextNode(`@keyframes hgm${key}{${mv}}@keyframes hgs${key}{${sh}}`));
  }
  return { move: `hgm${key}`, shade: `hgs${key}` };
}
const svgUri = new Map<string, string>();
const uriOf = (m: Market) => {
  let u = svgUri.get(m.code);
  if (!u) {
    u = `url("data:image/svg+xml;utf8,${encodeURIComponent(m.svg)}")`;
    svgUri.set(m.code, u);
  }
  return u;
};

/** 一面隨風飄動的國旗（3:2，旗桿在左邊）。 */
function WavingFlagImpl({ market, width, phase = 0 }: { market: Market; width: number; phase?: number }) {
  if (Platform.OS === "web") return <WebFlag market={market} width={width} phase={phase} />;
  return <NativeFlag market={market} width={width} phase={phase} />;
}

/** 隨風飄動的國旗；用 memo 包起來：位置每格都在變的外層重畫時，旗面本身（幾十個細條）不用跟著重畫。 */
export const WavingFlag = memo(WavingFlagImpl);

function WebFlag({ market, width, phase }: { market: Market; width: number; phase: number }) {
  const height = Math.round((width * 2) / 3);
  const delay = `${(-(phase * 0.173 * 2.4) % 2.4).toFixed(2)}s`;
  const n = stripCount(width);
  const sw = width / n;
  const shaded = width >= 56;
  const anim = (name: string) => ({ animationName: name, animationDuration: "2.4s", animationDelay: delay, animationIterationCount: "infinite", animationTimingFunction: "linear" });
  return (
    <View style={{ width, height }} pointerEvents="none">
      {Array.from({ length: n }, (_, i) => {
        const k = webKeys(n, i);
        return (
          <View
            key={i}
            style={
              {
                position: "absolute",
                left: i * sw,
                top: 0,
                width: sw + 0.7,
                height,
                borderTopWidth: 2,
                borderBottomWidth: 2,
                borderLeftWidth: i === 0 ? 2 : 0,
                borderRightWidth: i === n - 1 ? 2 : 0,
                borderColor: "#4a3a5a",
                backgroundColor: "#fff",
                backgroundImage: uriOf(market),
                backgroundSize: `${width}px ${height - 4}px`,
                backgroundPosition: `${-(i * sw)}px 0px`,
                backgroundRepeat: "no-repeat",
                willChange: "transform",
                ...anim(k.move),
              } as object
            }
          >
            {shaded ? <View style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, backgroundColor: "#101030", opacity: 0.2, ...anim(k.shade) } as object} /> : null}
          </View>
        );
      })}
    </View>
  );
}

function NativeFlag({ market, width, phase }: { market: Market; width: number; phase: number }) {
  if (width < 40) return <NativeSimpleFlag market={market} width={width} phase={phase} />;
  return <NativeClothFlag market={market} width={width} phase={phase} />;
}

/** 手機：旗面切條，每條的 translateY 跟著共用的風時鐘，相位順著旗面傳遞。 */
function NativeClothFlag({ market, width, phase }: { market: Market; width: number; phase: number }) {
  const clock = useWind();
  const height = Math.round((width * 2) / 3);
  const n = stripCount(width);
  const sw = width / n;
  const off = phase * 0.173;
  return (
    <View style={{ width, height }} pointerEvents="none">
      {Array.from({ length: n }, (_, i) => {
        const u = (i + 0.5) / n;
        const ty = clock.interpolate({ inputRange: KEYS, outputRange: KEYS.map((t) => (waveY(u, t + off) / 100) * height) });
        const sh = clock.interpolate({ inputRange: KEYS, outputRange: KEYS.map((t) => waveShade(u, t + off)) });
        return (
          <Animated.View key={i} style={{ position: "absolute", left: i * sw, top: 0, width: sw + 0.7, height, overflow: "hidden", transform: [{ translateY: ty }] }}>
            <View style={{ position: "absolute", left: -(i * sw), top: 2, width, height: height - 4 }}>
              <SvgXml xml={market.svg} width={width} height={height - 4} preserveAspectRatio="none" />
            </View>
            <View style={{ position: "absolute", left: 0, right: 0, top: 0, height: 2, backgroundColor: "#4a3a5a" }} />
            <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 2, backgroundColor: "#4a3a5a" }} />
            {i === 0 ? <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 2, backgroundColor: "#4a3a5a" }} /> : null}
            {i === n - 1 ? <View style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: 2, backgroundColor: "#4a3a5a" }} /> : null}
            <Animated.View style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, backgroundColor: "#101030", opacity: sh }} />
          </Animated.View>
        );
      })}
    </View>
  );
}

function NativeSimpleFlag({ market, width, phase }: { market: Market; width: number; phase: number }) {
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

