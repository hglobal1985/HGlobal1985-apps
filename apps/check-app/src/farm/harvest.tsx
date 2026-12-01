import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Modal, Pressable, Text, useWindowDimensions } from "react-native";
import { arc, runValue, useReduceMotion } from "./anim";
import { F } from "./palette";
import { PixelBox } from "./pixel-box";
import { Sprite } from "./sprite";
import { Confetti } from "./fx";
import { useSkin } from "./themes";
import { Bouquet } from "./vec";
import { Coin, GameText } from "./ui";

/**
 * 出貨動畫：作物一個個飛進出貨箱 → 箱子彈一下 → 金幣飛向右上角 → 「出貨完成」彈出（農場主題）。
 * 約 3 秒，點一下畫面可以直接跳過；使用者開了系統「減少動態效果」時不播飛行，只顯示結果。
 */
export function HarvestOverlay({ show, count, note, onDone }: { show: boolean; count: number; note: string; onDone: () => void }) {
  const { width: W, height: H } = useWindowDimensions();
  const reduce = useReduceMotion();
  const skin = useSkin();
  const garden = skin.paper;
  const hand = skin.hand;
  const [burst, setBurst] = useState(false); // 蠟筆風格：出貨完成時彩帶爆開
  const n = Math.max(1, Math.min(5, count));
  const crops = useRef([...Array(5)].map(() => new Animated.Value(0))).current;
  const coins = useRef([...Array(6)].map(() => new Animated.Value(0))).current;
  const hop = useRef(new Animated.Value(0)).current;
  const banner = useRef(new Animated.Value(0)).current;
  const alive = useRef(true);
  const binX = W / 2;
  const binY = H * 0.5;

  useEffect(() => {
    alive.current = true;
    if (!show) return;
    [...crops, ...coins, hop, banner].forEach((v) => v.setValue(0));
    setBurst(false);
    let timer: ReturnType<typeof setTimeout>;
    const finish = (ms: number) => {
      timer = setTimeout(() => alive.current && onDone(), ms);
    };
    if (reduce) {
      banner.setValue(1);
      finish(1800);
      return () => {
        alive.current = false;
        clearTimeout(timer);
      };
    }
    (async () => {
      await Promise.all(crops.slice(0, n).map((v, i) => runValue(v, 650, i * 170, Easing.in(Easing.quad))));
      if (!alive.current) return;
      Animated.sequence([Animated.timing(hop, { toValue: 1, duration: 110, useNativeDriver: true }), Animated.timing(hop, { toValue: 0, duration: 140, useNativeDriver: true })]).start();
      await Promise.all(coins.map((v, i) => runValue(v, 620, i * 90, Easing.in(Easing.quad))));
      if (!alive.current) return;
      Animated.timing(banner, { toValue: 1, duration: 480, easing: Easing.out(Easing.back(2)), useNativeDriver: true }).start();
      if (hand) setBurst(true);
      finish(1700);
    })();
    return () => {
      alive.current = false;
      clearTimeout(timer);
    };
  }, [show, n, reduce, hand, crops, coins, hop, banner, onDone]);

  if (!show) return null;
  return (
    <Modal transparent visible animationType="fade" onRequestClose={onDone} statusBarTranslucent>
      <Pressable accessibilityRole="button" accessibilityLabel="略過動畫" onPress={onDone} style={{ flex: 1, backgroundColor: "rgba(74,44,20,0.45)" }}>
        {/* 出貨箱（花園手帳＝花束包裝：花一朵朵飛進花束） */}
        <Animated.View style={{ position: "absolute", left: binX - (garden && !hand ? 55 : 50), top: binY - (garden && !hand ? 70 : 40), transform: [{ scaleY: hop.interpolate({ inputRange: [0, 1], outputRange: [1, hand ? 0.7 : 0.78] }) }, { rotate: hop.interpolate({ inputRange: [0, 1], outputRange: ["0deg", hand ? "-7deg" : "0deg"] }) }] }}>
          {garden && !hand ? <Bouquet size={110} /> : <Sprite name="chest" px={hand ? 6 : 5} />}
        </Animated.View>
        {/* 作物飛進箱子 */}
        {crops.slice(0, n).map((v, i) => {
          const sx = binX + (i - (n - 1) / 2) * 58 - 16;
          const sy = H * 0.78;
          const ay = arc(0, binY - sy, 150);
          return (
            <Animated.View
              key={i}
              style={{
                position: "absolute",
                left: sx,
                top: sy,
                opacity: v.interpolate({ inputRange: [0, 0.92, 1], outputRange: [1, 1, 0] }),
                transform: [
                  { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, binX - 16 - sx] }) },
                  { translateY: v.interpolate({ inputRange: ay.input, outputRange: ay.out }) },
                  { scale: v.interpolate({ inputRange: [0, 1], outputRange: [1.4, 0.55] }) },
                  { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "300deg"] }) },
                ],
              }}
            >
              <Sprite name="tomato" px={2} />
            </Animated.View>
          );
        })}
        {/* 金幣飛向右上角 */}
        {coins.map((v, i) => {
          const tx = W - 46;
          const ty = 54;
          const ax = arc(0, tx - (binX - 11), 60);
          const ay = arc(0, ty - (binY - 11), 90);
          return (
            <Animated.View
              key={i}
              style={{
                position: "absolute",
                left: binX - 11,
                top: binY - 11,
                opacity: v.interpolate({ inputRange: [0, 0.01, 0.95, 1], outputRange: [0, 1, 1, 0] }),
                transform: [{ translateX: v.interpolate({ inputRange: ax.input, outputRange: ax.out }) }, { translateY: v.interpolate({ inputRange: ay.input, outputRange: ay.out }) }, { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "540deg"] }) }],
              }}
            >
              <Coin size={24} />
            </Animated.View>
          );
        })}
        {/* 結果 */}
        <Animated.View style={{ position: "absolute", left: 28, right: 28, top: H * 0.16, opacity: banner, transform: [{ scale: banner.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }}>
          <PixelBox tone="cream" bw={4} pad={16} gap={6} innerStyle={{ alignItems: "center", gap: 6 }}>
            <GameText size={30} style={{ letterSpacing: 2 }}>{garden && !hand ? "花束包好了！" : "出貨完成！"}</GameText>
            <Text style={{ fontSize: 16, color: F.muted, textAlign: "center", lineHeight: 22, fontWeight: "700" }}>{note}</Text>
          </PixelBox>
        </Animated.View>
        {hand ? <Confetti fire={burst} count={44} /> : null}
      </Pressable>
    </Modal>
  );
}
