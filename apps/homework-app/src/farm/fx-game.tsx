/**
 * 蠟筆塗鴉風格的「遊戲化」元素（杜杜龍 2026-12-02）：等級與經驗條（依總分，每 10 分升一級）。
 * 只在 useSkin().hand 時顯示；等級只是畫面上的趣味，不寫進資料庫、不影響成績。
 */
import { useEffect, useRef } from "react";
import { Animated, Easing, Text, View } from "react-native";
import { Hop, Twinkle, useCountUp } from "./fx";
import { useReduceMotion } from "./anim";
import { useSkin } from "./themes";
import { GameText } from "./ui";

const TITLES: [number, string][] = [[1, "種子新手"], [3, "小園丁"], [5, "花匠"], [7, "農場主"], [9, "豐收達人"], [12, "傳說園長"]];
export const levelOf = (total: number) => Math.min(99, Math.floor(Math.max(0, total) / 10) + 1);
export const titleOf = (lv: number) => [...TITLES].reverse().find(([min]) => lv >= min)![1];

export function LevelBadge({ total }: { total: number }) {
  const sk = useSkin();
  const reduce = useReduceMotion();
  const lv = levelOf(total);
  const into = Math.max(0, total) % 10;
  const fill = useRef(new Animated.Value(reduce ? into / 10 : 0)).current;
  useEffect(() => {
    if (reduce) {
      fill.setValue(into / 10);
      return;
    }
    Animated.timing(fill, { toValue: into / 10, duration: 1100, delay: 300, easing: Easing.out(Easing.back(1.4)), useNativeDriver: false }).start();
  }, [into, reduce, fill]);
  const shown = useCountUp(lv, sk.hand, 800);
  if (!sk.hand) return null;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }} accessibilityLabel={`等級 ${lv}，${titleOf(lv)}，再 ${Math.round((10 - into) * 10) / 10} 分升級`}>
      <Hop height={5} pause={2400}>
        <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: "#ffd23f", borderWidth: 3, borderColor: sk.edge, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontSize: 9, fontWeight: "800", color: sk.edge, marginBottom: -3 }}>Lv</Text>
          <Text style={{ fontSize: 20, fontWeight: "900", color: sk.edge }}>{Math.round(shown)}</Text>
        </View>
        <Twinkle size={13} style={{ right: -6, top: -6 }} />
      </Hop>
      <View style={{ flex: 1, gap: 3 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
          <GameText size={15}>{titleOf(lv)}</GameText>
          <Text style={{ fontSize: 12, fontWeight: "700", color: sk.muted }}>再 {Math.round((10 - into) * 10) / 10} 分升級</Text>
        </View>
        <View style={{ height: 14, borderRadius: 7, backgroundColor: sk.track, borderWidth: 2, borderColor: sk.trackEdge, overflow: "hidden" }}>
          <Animated.View style={{ height: "100%", width: fill.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }), backgroundColor: "#ffb347", borderRightWidth: 2, borderRightColor: sk.trackEdge }} />
        </View>
      </View>
    </View>
  );
}
