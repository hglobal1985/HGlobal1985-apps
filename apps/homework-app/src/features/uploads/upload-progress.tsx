import { useEffect, useRef } from "react";
import { Animated, Easing, View } from "react-native";
import { useReduceMotion } from "@/farm/anim";
import { PixelBox } from "@/farm/pixel-box";
import { BloomLoader } from "@/farm/bloom-loader";
import { useSkin } from "@/farm/themes";
import { GameText } from "@/farm/ui";

/**
 * 上傳／轉存進度（花園主題「加工機」）：紫錐花綻放動畫（BloomLoader，一直循環到結束）＋進度條。
 * 與共用版（packages/ui 的 upload-progress）介面相同；@/ 先找 App 自己的，所以繳作業系統用這份。
 */
export function UploadProgress({ label, pct, detail }: { label: string; pct: number | null; detail?: string }) {
  const run = useRef(new Animated.Value(0)).current;
  const reduce = useReduceMotion();
  useEffect(() => {
    if (pct !== null || reduce) return;
    const a = Animated.loop(Animated.timing(run, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.ease), useNativeDriver: false }));
    a.start();
    return () => a.stop();
  }, [pct, run, reduce]);
  const sk = useSkin();
  const garden = sk.paper;
  const blocks = 20;
  const lit = pct === null ? 0 : Math.round((Math.max(0, Math.min(100, pct)) / 100) * blocks);
  return (
    <PixelBox tone="wood" bw={2} pad={10} gap={8}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }} accessibilityRole="progressbar" accessibilityValue={pct === null ? undefined : { min: 0, max: 100, now: pct }}>
        <BloomLoader size={44} />
        <View style={{ flex: 1 }}>
          <GameText size={14}>{label}</GameText>
        </View>
        <GameText size={16}>{pct === null ? (detail ?? "處理中…") : `${pct}%`}</GameText>
      </View>
      <View style={{ height: garden ? 14 : 18, backgroundColor: garden ? sk.track : "#5e3a1e", borderRadius: garden ? 7 : 0, borderWidth: garden ? 1.2 : 0, borderColor: sk.trackEdge, padding: garden ? 0 : 3, flexDirection: "row", gap: garden ? 0 : 2, overflow: "hidden" }}>
        {pct === null ? (
          <Animated.View style={{ position: "absolute", top: garden ? 0 : 3, bottom: garden ? 0 : 3, width: "30%", backgroundColor: garden ? sk.petal : "#74bd3f", left: run.interpolate({ inputRange: [0, 1], outputRange: ["-30%", "100%"] }) }} />
        ) : (
          garden ? <View style={{ width: `${pct}%`, backgroundColor: sk.petal }} /> : Array.from({ length: blocks }, (_, i) => <View key={i} style={{ flex: 1, backgroundColor: i < lit ? "#74bd3f" : "#7d4d26" }} />)
        )}
      </View>
      {pct !== null && detail ? <GameText size={12}>{detail}</GameText> : null}
    </PixelBox>
  );
}
