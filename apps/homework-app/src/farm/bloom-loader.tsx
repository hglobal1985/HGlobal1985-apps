/**
 * 紫錐花綻放動畫（杜杜龍 2026-12-02 選定第 9 款）：粉紫花瓣一瓣一瓣依序展開、整朵花綻放後合起，花心一直輕輕跳動，不斷循環直到結束。
 * 繳作業系統所有「處理中」的動畫都用它：上傳進度（features/uploads/upload-progress.tsx）、按鈕送出等待（kit.tsx 的 Btn busy，放在按鈕左邊）。
 * 為了讓使用者知道「還在處理」，不跟著系統的「減少動態效果」停止。
 */
import { useEffect, useRef } from "react";
import { Animated, Easing, View } from "react-native";
import { SvgXml } from "react-native-svg";

const N = 11;
const PETAL = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M50 42 C37 27 39 10 50 3 C61 10 63 27 50 42Z" fill="#e57bb0" stroke="#4a3a5a" stroke-width="5" stroke-linejoin="round"/><path d="M50 36 C48 26 49 16 50 10" stroke="#f7c4de" stroke-width="3" stroke-linecap="round" fill="none"/></svg>`;

export function BloomLoader({ size = 40 }: { size?: number }) {
  const t = useRef(new Animated.Value(0)).current;
  // 不用 Animated.loop（網頁版實測只播一次就停）：每一輪播完自己重新開始，直到元件消失
  useEffect(() => {
    let alive = true;
    const run = () => {
      t.setValue(0);
      Animated.timing(t, { toValue: 1, duration: 2600, easing: Easing.linear, useNativeDriver: false }).start(() => {
        if (alive) run();
      });
    };
    run();
    return () => {
      alive = false;
      t.stopAnimation();
    };
  }, [t]);
  const core = Math.round(size * 0.34);
  return (
    <View accessibilityLabel="處理中" style={{ width: size, height: size }}>
      {Array.from({ length: N }, (_, i) => {
        const s0 = (i / N) * 0.45; // 花瓣依序開始展開
        const scale = t.interpolate({ inputRange: [0, s0, s0 + 0.3, 0.85, 1], outputRange: [0.15, 0.15, 1, 1, 0.15], extrapolate: "clamp" });
        return (
          <Animated.View key={i} style={{ position: "absolute", left: 0, top: 0, width: size, height: size, transform: [{ rotate: `${(i * 360) / N}deg` }, { scale }] }}>
            <SvgXml xml={PETAL} width={size} height={size} />
          </Animated.View>
        );
      })}
      <Animated.View
        style={{
          position: "absolute",
          left: (size - core) / 2,
          top: (size - core) / 2,
          width: core,
          height: core,
          borderRadius: core / 2,
          backgroundColor: "#f0a21c",
          borderWidth: 2,
          borderColor: "#4a3a5a",
          transform: [{ scale: t.interpolate({ inputRange: [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1], outputRange: [1, 1.12, 1, 1.12, 1, 1.12, 1, 1.12, 1] }) }],
        }}
      />
    </View>
  );
}
