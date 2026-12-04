/**
 * 國旗「柔軟布料」飄揚元件（杜杜龍 2026-12-02；不含國旗資料：首頁只要台灣一面，不必把 61 國的圖一起下載，各國資料在 ada-flag-data.ts）。
 * 做法：旗面沿著旗桿方向切成很多細直條，每條上下浮動的相位順著旗面「從旗桿傳到旗尾」——靠旗桿幾乎不動、愈到旗尾起伏愈大，
 * 像布被風吹出一道道波浪；每條再疊一層明暗（波峰亮、波谷暗）。
 * - 網頁版：用 <canvas> 逐幀畫，每條只有約 1.5 像素寬、位置是連續的小數，所以邊緣平滑、沒有階梯狀的「橫條紋馬賽克」
 *   （舊版用 5～10 條粗直條，條與條之間會錯開成階梯，旗上的橫線也被切斷）。全部國旗共用一個逐幀迴圈。
 * - 手機 App：粗直條＋共用風時鐘（native driver），條數依旗大小 8／5／4。
 * anchor：旗桿在旗的哪一側（left＝旗桿在左、旗往右飄；right＝旗桿在右、旗往左飄；交誼廳右排用 right，兩排左右對稱）。
 * 不跟著系統「減少動態效果」停止（旗是裝飾、動作小）。
 */
import { createElement, memo, useEffect, useRef } from "react";
import { Animated, Easing, Platform, View } from "react-native";
import { SvgXml } from "react-native-svg";
import type { Market } from "./ada-flag-data";
import { INK } from "./util";

export type FlagAnchor = "left" | "right";
const CYCLE = 2.4; // 一個風的週期（秒）
const WAVE_K = 3.6; // 旗面上一個波長佔多少弧度
/** 離旗桿 u（0～1）處、風的時間 t（週期數）時，旗面上下位移（旗高的 %）。 */
const waveY = (u: number, t: number) => {
  const ph = Math.PI * 2 * t - u * WAVE_K;
  return (Math.sin(ph) * 6.5 + Math.sin(ph * 2.1 + 1) * 1.3) * Math.pow(u, 1.15);
};
// 陰影（波谷的暗面）：深色、加強（杜杜龍 2026-12-02：以前太不明顯）；交誼廳與中央花園都用這個元件，所以一起變
const waveShade = (u: number, t: number, soft = false) => {
  const dip = Math.max(0, -Math.cos(Math.PI * 2 * t - u * WAVE_K));
  // soft（交誼廳）：陰影範圍窄（只在波谷最深處）、顏色淡；一般（中央花園）：範圍寬、顏色深
  return soft ? 0.03 + 0.2 * Math.pow(dip, 3) * (0.5 + u * 0.5) : Math.min(0.7, 0.16 + 0.5 * dip * (0.45 + u));
};

/** 一面隨風飄動的國旗（3:2）；memo：外層位置每格都在變，旗面本身不用跟著重畫。 */
export const WavingFlag = memo(function WavingFlag({ market, width, phase = 0, anchor = "left", animated = true, soft = false, density = 1 }: { market: Market; width: number; phase?: number; anchor?: FlagAnchor; animated?: boolean; soft?: boolean; /** 整個畫面被放大幾倍：網頁版用更細的點陣，放大才不糊。 */ density?: number }) {
  // animated＝false：只畫靜止的一格（交誼廳只讓正在檢視的那一排飄動，其他排不吃效能）
  return Platform.OS === "web" ? <CanvasFlag market={market} width={width} phase={phase} anchor={anchor} animated={animated} soft={soft} density={density} /> : <NativeClothFlag market={market} width={width} phase={phase} anchor={anchor} animated={animated} soft={soft} />;
});

// ───────── 網頁版：canvas ─────────
const rasters = new Map<string, HTMLCanvasElement | "loading">();
/** 國旗點陣圖（依畫面像素大小各存一份）；還沒載入好回 null，載入完下一幀就畫得出來。 */
function rasterOf(m: Market, pw: number, ph: number): HTMLCanvasElement | null {
  const key = `${m.code}@${pw}`;
  const got = rasters.get(key);
  if (got && got !== "loading") return got;
  if (!got) {
    rasters.set(key, "loading");
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = pw;
      c.height = ph;
      c.getContext("2d")?.drawImage(img, 0, 0, pw, ph);
      rasters.set(key, c);
    };
    img.onerror = () => rasters.delete(key);
    img.src = `data:image/svg+xml;utf8,${encodeURIComponent(m.svg.replace("<svg ", `<svg width="${pw}" height="${ph}" preserveAspectRatio="none" `))}`;
  }
  return null;
}

/** 全部國旗共用一個逐幀迴圈：沒有國旗在畫面上就停。 */
const live = new Set<(now: number) => void>();
let loopId = 0;
function loop(now: number) {
  live.forEach((draw) => draw(now / 1000));
  loopId = live.size ? requestAnimationFrame(loop) : 0;
}

function CanvasFlag({ market, width, phase, anchor, animated, soft, density }: { market: Market; width: number; phase: number; anchor: FlagAnchor; animated: boolean; soft: boolean; density: number }) {
  const height = Math.round(width / market.ratio);
  const margin = Math.ceil(height * 0.14); // 上下留給波浪起伏的空間
  const ref = useRef<unknown>(null);
  useEffect(() => {
    const cv = ref.current as HTMLCanvasElement | null;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    const dpr = Math.min(4, (window.devicePixelRatio || 1) * density);
    const pw = Math.max(8, Math.round(width * dpr));
    const ph = Math.round(pw / market.ratio);
    const cols = Math.max(14, Math.min(96, Math.round(width / 1.5)));
    const colW = width / cols;
    const off = phase * 0.173;
    const draw = (sec: number) => {
      const img = rasterOf(market, pw, ph);
      ctx.clearRect(0, 0, cv.width, cv.height);
      if (!img) return;
      const t = sec / CYCLE + off;
      for (let c = 0; c < cols; c += 1) {
        const x = c * colW;
        const u = anchor === "left" ? (c + 0.5) / cols : 1 - (c + 0.5) / cols;
        const dy = margin + (waveY(u, t) / 100) * height;
        const dx = x * dpr;
        const dw = colW * dpr + 0.5; // 稍微重疊，不留縫
        // 旗面（上下各留 2px 給描邊）
        ctx.drawImage(img, (c * pw) / cols, (2 / height) * ph, pw / cols, ph - (4 / height) * ph, dx, (dy + 2) * dpr, dw, (height - 4) * dpr);
        ctx.fillStyle = INK;
        ctx.fillRect(dx, dy * dpr, dw, 2 * dpr);
        ctx.fillRect(dx, (dy + height - 2) * dpr, dw, 2 * dpr);
        if (c === 0 || c === cols - 1) ctx.fillRect(c === 0 ? dx : dx + dw - 2 * dpr, dy * dpr, 2 * dpr, height * dpr);
      }
      // 明暗：整面旗一次疊上一條漸層（只染在已經畫了旗的地方），不逐條疊，才不會出現一條條的細直紋
      const g = ctx.createLinearGradient(0, 0, width * dpr, 0);
      for (let q = 0; q <= 10; q += 1) {
        const x = q / 10;
        g.addColorStop(x, `rgba(6,6,32,${waveShade(anchor === "left" ? x : 1 - x, t, soft).toFixed(3)})`);
      }
      ctx.globalCompositeOperation = "source-atop";
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.globalCompositeOperation = "source-over";
    };
    if (animated) {
      live.add(draw);
      if (!loopId) loopId = requestAnimationFrame(loop);
      return () => {
        live.delete(draw);
      };
    }
    // 靜止：畫一格就好（圖還沒載好就隔一下再試，最多 40 次）
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const once = () => {
      draw(0);
      const got = rasters.get(`${market.code}@${pw}`);
      if ((!got || got === "loading") && (tries += 1) < 40) timer = setTimeout(once, 120);
    };
    once();
    return () => clearTimeout(timer);
  }, [market, width, height, margin, phase, anchor, animated, density]);
  const dpr = typeof window === "undefined" ? 1 : Math.min(4, (window.devicePixelRatio || 1) * density);
  return (
    <View style={{ width, height }} pointerEvents="none">
      {createElement("canvas" as never, {
        ref,
        width: Math.round(width * dpr),
        height: Math.round((height + margin * 2) * dpr),
        style: { position: "absolute", left: 0, top: -margin, width, height: height + margin * 2, pointerEvents: "none" },
      } as never)}
    </View>
  );
}

// ───────── 手機 App：粗直條＋共用風時鐘 ─────────
const wind = new Animated.Value(0);
let windUsers = 0;
let windLoop: Animated.CompositeAnimation | null = null;
function useWind(on: boolean): Animated.Value {
  useEffect(() => {
    if (!on) return;
    windUsers += 1;
    if (!windLoop) {
      windLoop = Animated.loop(Animated.timing(wind, { toValue: 1, duration: CYCLE * 1000, easing: Easing.linear, useNativeDriver: true }));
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
  }, [on]);
  return wind;
}
const KEYS = Array.from({ length: 17 }, (_, i) => i / 16);
const stripCount = (w: number) => (w >= 56 ? 8 : w >= 34 ? 5 : 4);

function NativeClothFlag({ market, width, phase, anchor, animated, soft }: { market: Market; width: number; phase: number; anchor: FlagAnchor; animated: boolean; soft: boolean }) {
  const clock = useWind(animated);
  const height = Math.round(width / market.ratio);
  const n = stripCount(width);
  const sw = width / n;
  const off = phase * 0.173;
  return (
    <View style={{ width, height }} pointerEvents="none">
      {Array.from({ length: n }, (_, i) => {
        const u = anchor === "left" ? (i + 0.5) / n : 1 - (i + 0.5) / n;
        const ty = !animated ? (waveY(u, off) / 100) * height : clock.interpolate({ inputRange: KEYS, outputRange: KEYS.map((t) => (waveY(u, t + off) / 100) * height) });
        const sh = !animated ? waveShade(u, off, soft) : clock.interpolate({ inputRange: KEYS, outputRange: KEYS.map((t) => waveShade(u, t + off, soft)) });
        return (
          <Animated.View key={i} style={{ position: "absolute", left: i * sw, top: 0, width: sw + 0.7, height, overflow: "hidden", transform: [{ translateY: ty }] }}>
            <View style={{ position: "absolute", left: -(i * sw), top: 2, width, height: height - 4 }}>
              <SvgXml xml={market.svg} width={width} height={height - 4} preserveAspectRatio="none" />
            </View>
            <View style={{ position: "absolute", left: 0, right: 0, top: 0, height: 2, backgroundColor: INK }} />
            <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 2, backgroundColor: INK }} />
            {i === 0 ? <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 2, backgroundColor: INK }} /> : null}
            {i === n - 1 ? <View style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: 2, backgroundColor: INK }} /> : null}
            <Animated.View style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, backgroundColor: "#060620", opacity: sh }} />
          </Animated.View>
        );
      })}
    </View>
  );
}
