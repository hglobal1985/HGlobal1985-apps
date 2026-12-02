/**
 * 繳作業專屬的提示視窗元件（杜杜龍 2026-12-02）：畫面正中央、深色遮罩、奶黃色大圓角卡片、超大按鈕。
 * 「新版本提示」「購買商品確認」都用它，以後繳作業系統所有需要使用者注意的提示一律用這個元件，不要另外做樣式。
 * 按鈕：第一顆（tone="main"）是粉紅色、會輕輕跳動；tone="cancel" 是奶油色。沒有給 onClose 時視窗不能關閉（只能按按鈕）。
 */
import { useEffect, useRef } from "react";
import { Animated, Easing, Pressable, Text, View } from "react-native";

export type GameDialogAction = { label: string; onPress: () => void; tone?: "main" | "cancel"; disabled?: boolean };

export function GameDialog({ open, emoji, title, message, actions, onClose }: { open: boolean; emoji?: string; title: string; message?: string; actions: GameDialogAction[]; /** 點遮罩的行為（沒給＝不能點遮罩關閉）。 */ onClose?: () => void }) {
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!open) return;
    const a = Animated.loop(Animated.sequence([Animated.timing(pulse, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }), Animated.timing(pulse, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true })]));
    a.start();
    return () => a.stop();
  }, [open, pulse]);
  if (!open) return null;
  return (
    <View accessibilityViewIsModal style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: 100000, alignItems: "center", justifyContent: "center", padding: 24 }}>
      <Pressable accessibilityLabel="關閉" disabled={!onClose} onPress={onClose} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: "rgba(40,30,60,.78)" }} />
      <View style={{ width: "100%", maxWidth: 380, backgroundColor: "#fff2b8", borderWidth: 5, borderColor: "#4a3a5a", borderRadius: 28, padding: 24, alignItems: "center", gap: 14 }}>
        {emoji ? <Text style={{ fontSize: 64 }}>{emoji}</Text> : null}
        <Text style={{ fontSize: 28, fontWeight: "900", color: "#4a3a5a", textAlign: "center" }}>{title}</Text>
        {message ? <Text style={{ fontSize: 17, fontWeight: "700", color: "#4a3a5a", textAlign: "center", lineHeight: 25 }}>{message}</Text> : null}
        <View style={{ alignSelf: "stretch", gap: 10 }}>
          {actions.map((a, i) => {
            const main = (a.tone ?? (i === 0 ? "main" : "cancel")) === "main";
            const btn = (
              <Pressable accessibilityRole="button" accessibilityLabel={a.label} disabled={a.disabled} onPress={a.onPress} style={{ minHeight: main ? 68 : 56, backgroundColor: main ? "#ff6f91" : "#fffdf0", opacity: a.disabled ? 0.5 : 1, borderWidth: 4, borderColor: main ? "#b8345a" : "#4a3a5a", borderRadius: 22, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontSize: main ? 26 : 20, fontWeight: "900", color: main ? "#fff" : "#4a3a5a", letterSpacing: main ? 2 : 0 }}>{a.label}</Text>
              </Pressable>
            );
            return main ? <Animated.View key={a.label} style={{ transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] }) }] }}>{btn}</Animated.View> : <View key={a.label}>{btn}</View>;
          })}
        </View>
      </View>
    </View>
  );
}
