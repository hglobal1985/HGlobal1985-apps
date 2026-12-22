/**
 * 訪客的「登入註冊的好處」介紹頁（杜杜龍 2026-12-22，規則見 docs/rules/reels-home.md）：
 * 沒登入時，每滑 N 支短影音（後台「首頁短影音設定」，預設 10，0＝不顯示）插一整頁，可以照常往上滑走，再滑 N 支又出現一次。
 * 品牌深綠漸層底（不是黑底）；列的好處都是 App 真的有的功能；「登入／註冊」走既有登入流程（設定頁登入面板，登入後回到短影音）。
 * 會員看不到；這一頁不算觀看、不記行為紀錄（沒有教材編號）。至尊模式字放大。
 */
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { useModeProfile } from "@/lib/app-mode";
import { space } from "@/theme/tokens";
import { ThumbFallback } from "@/ui";

type Icon = ComponentProps<typeof Ionicons>["name"];
const PERKS: [Icon, string][] = [
  ["play-circle-outline", "看完整課程，線上報名課程"],
  ["thumbs-up-outline", "按讚、留言，把喜歡的影片加到我的清單"],
  ["time-outline", "「學習中」自動記住看到哪裡，下次接著看"],
  ["notifications-outline", "訂閱系列，有新課程上架就通知你"],
  ["cloud-upload-outline", "Line雲端頻道：LINE 傳來的照片、影片自動幫你存好"],
  ["chatbubbles-outline", "聊天與好友，和夥伴一起學習"],
];

export function ReelPromoPage({ height, topPad }: { height: number; topPad: number }) {
  const big = useModeProfile().bigNav;
  const k = big ? 1.25 : 1;
  return (
    <View style={{ height, overflow: "hidden", justifyContent: "center", paddingTop: topPad + space.lg, paddingBottom: space.lg, paddingHorizontal: space.lg }}>
      <Svg pointerEvents="none" width="100%" height="100%" style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 1 1">
        <Defs>
          <LinearGradient id="reelPromoBg" x1="0" y1="0" x2="0.4" y2="1">
            <Stop offset="0" stopColor="#14824F" />
            <Stop offset="1" stopColor="#063A24" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="1" height="1" fill="url(#reelPromoBg)" />
      </Svg>
      <View style={{ width: "100%", maxWidth: 520, alignSelf: "center", gap: space.md * k }}>
        <View style={{ alignItems: "center", gap: space.sm }}>
          <View style={styles.logo}>
            <ThumbFallback size={Math.round(56 * k)} />
          </View>
          <Text accessibilityRole="header" style={[styles.title, { fontSize: 24 * k, lineHeight: 31 * k }]}>
            登入寰宇行動大學{"\n"}解鎖完整學習
          </Text>
        </View>
        <View style={{ gap: big ? 14 : 12 }}>
          {PERKS.map(([icon, text]) => (
            <View key={text} style={styles.row}>
              <View style={[styles.dot, { width: 40 * k, height: 40 * k, borderRadius: 20 * k }]}>
                <Ionicons name={icon} size={Math.round(22 * k)} color="#FFFFFF" />
              </View>
              <Text style={[styles.perk, { fontSize: 16 * k, lineHeight: 22 * k }]}>{text}</Text>
            </View>
          ))}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="登入或註冊" onPress={() => router.push({ pathname: "/me", params: { next: "/" } })} style={({ pressed }) => [styles.btn, { height: 54 * k, opacity: pressed ? 0.85 : 1 }]}>
          <Ionicons name="log-in-outline" size={Math.round(22 * k)} color="#0C603C" />
          <Text style={[styles.btnText, { fontSize: 18 * k }]}>登入／註冊（免費）</Text>
        </Pressable>
        <View style={{ alignItems: "center", gap: 2 }}>
          <Ionicons name="chevron-up" size={Math.round(20 * k)} color="rgba(255,255,255,0.75)" />
          <Text style={[styles.hint, { fontSize: 13 * k }]}>往上滑繼續看</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  logo: { borderRadius: 18, overflow: "hidden", backgroundColor: "#FFFFFF", padding: 6 },
  title: { color: "#FFFFFF", fontWeight: "800", textAlign: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: space.md },
  dot: { backgroundColor: "rgba(255,255,255,0.16)", alignItems: "center", justifyContent: "center" },
  perk: { flex: 1, color: "#FFFFFF", fontWeight: "600" },
  btn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.sm, borderRadius: 27, backgroundColor: "#FFFFFF", marginTop: space.sm },
  btnText: { color: "#0C603C", fontWeight: "800" },
  hint: { color: "rgba(255,255,255,0.75)", textAlign: "center" },
});
