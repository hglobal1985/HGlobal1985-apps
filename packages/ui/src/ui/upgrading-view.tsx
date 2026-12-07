import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef } from "react";
import { Animated, Easing, Platform, StyleSheet, View } from "react-native";
import { UPGRADING_HINT, UPGRADING_TITLE } from "../../../server-shared/src/upgrading";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { Button } from "./button";
import { AppText } from "./text";

/**
 * 「網站正在升級中，請3分鐘後再試」畫面（杜杜龍 2026-12-07 定稿，全生態系統唯一一份；行動大學與繳作業系統共用）。
 * AI 正在部署更新、伺服器錯誤、會員中心暫時連不上……任何「網站這邊暫時回不出結果」都顯示它，不再顯示「暫時無法載入／網路連線不穩定」嚇到人。
 *
 * 升級動畫：圓形徽章裡三個向上的箭頭由下往上依序亮起（像升級進度），外圈虛線環慢慢轉（表示正在處理）。
 * 文字固定取 packages/server-shared/src/upgrading.ts，不可另寫。
 * - onRetry：「重新整理」要做的事（通常是重新讀取這頁資料）；沒給時，網頁版會重新載入整個網頁，App 版不顯示按鈕。
 * - compact：放在面板、分頁裡的小區塊版（徽章較小、間距較小）。
 * 整頁錯誤請用 ErrorView：它收到升級中這一類訊息會自動改顯示這個元件；有明確原因（找不到、沒有權限）才顯示原因。
 */
export function UpgradingView({ onRetry, compact = false }: { onRetry?: () => void; compact?: boolean }) {
  const { c } = useTheme();
  const climb = useRef(new Animated.Value(0)).current;
  const spin = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    // 只是小圖示，用 JS 驅動（網頁上 useNativeDriver:true 實測不會動）。
    const a = Animated.loop(Animated.timing(climb, { toValue: 1, duration: 1500, easing: Easing.linear, useNativeDriver: false }));
    const b = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 6000, easing: Easing.linear, useNativeDriver: false }));
    a.start();
    b.start();
    return () => {
      a.stop();
      b.stop();
    };
  }, [climb, spin]);
  const reload = onRetry ?? (Platform.OS === "web" && typeof window !== "undefined" ? () => window.location.reload() : undefined);
  const size = compact ? 60 : 76;
  const arrow = compact ? 20 : 26;
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  // 三個箭頭（由下往上 i=0,1,2）：各自在一輪裡的不同時間亮起，再一起淡回去，看起來像一格一格往上升。
  const lit = (i: number) => {
    const s = 0.12 + i * 0.2;
    return climb.interpolate({ inputRange: [0, s, s + 0.14, 0.82, 1], outputRange: [0.22, 0.22, 1, 1, 0.22], extrapolate: "clamp" });
  };
  const lift = climb.interpolate({ inputRange: [0, 0.7, 0.82, 1], outputRange: [3, -2, -2, 3] });
  return (
    <View style={[styles.box, compact && styles.compact, { backgroundColor: c.surface, borderColor: c.border }]} accessibilityRole="alert" accessibilityLabel={`${UPGRADING_TITLE}，${UPGRADING_HINT}`}>
      <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center", marginBottom: space.xs }}>
        <View style={[StyleSheet.absoluteFill, { borderRadius: size / 2, backgroundColor: c.accentSoft }]} />
        <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: size / 2, borderWidth: 2, borderStyle: "dashed", borderColor: c.accentText, opacity: 0.45, transform: [{ rotate }] }]} />
        <Animated.View style={{ alignItems: "center", transform: [{ translateY: lift }] }}>
          {[2, 1, 0].map((i) => (
            <Animated.View key={i} style={{ opacity: lit(i), marginTop: i === 2 ? 0 : -arrow * 0.55 }}>
              <Ionicons name="chevron-up" size={arrow} color={c.accentText} />
            </Animated.View>
          ))}
        </Animated.View>
      </View>
      <AppText variant="headline" style={{ textAlign: "center" }}>
        {UPGRADING_TITLE}
      </AppText>
      <AppText tone="muted" variant="callout" style={{ textAlign: "center" }}>
        {UPGRADING_HINT}
      </AppText>
      {reload ? <Button variant="secondary" label="重新整理" icon="refresh" onPress={reload} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: "center", gap: space.sm, padding: space.xl, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  compact: { gap: space.xs, padding: space.lg },
});
