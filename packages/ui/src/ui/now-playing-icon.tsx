import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef, type ReactNode } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { usePlayer } from "@/features/player/use-player";
import { iconSizeFor } from "@/lib/icon-px";
import { useTheme } from "@/theme/theme";
import { LoadingLadybug } from "./loading-ladybug";

/**
 * 章節清單裡「這一列是目前選的章節」的圖示，狀態一律以全站播放器的實際狀態為準（與下方播放控制列同一份資料）：
 * 圖示一律跟下方播放控制列同一種語言（顯示「按下去會發生什麼」）：
 * - 播放器真的在播這一堂：暫停圖示（兩條直線）＋呼吸動畫（放大縮小、變淡再變回來），點一下＝暫停。
 * - 沒在播（暫停、載入中、手機瀏覽器擋掉自動播放、播放器還在換上一堂）：靜止的播放三角形，點一下＝播放。
 * lessonId＝這一列的章節編號；播放器的目前章節不是它時，一律當作「還沒開始」。
 */
export function NowPlayingIcon({ size = 36, lessonId, color, state, face }: { /** 底下照常顯示的左側圖示（分享者大頭照等，杜杜龍 2026-12-21 全站）：有給就保留它，播放／暫停改成疊在正中間、沒有實心圓底。 */ face?: ReactNode; size?: number; lessonId?: string; /** 預設主題強調色；放在深色底（正在播放整列變色）時給白色。 */ color?: string; /** 不是全站播放器播的（附件影音，杜杜龍 2026-12-12）：直接給播放狀態，動畫與顏色完全相同。 */ state?: { playing: boolean; loading: boolean } }) {
  const { c } = useTheme();
  const s = usePlayer();
  const mine = !lessonId || s.track?.lessonId === lessonId;
  const live = state ? state.playing : mine && s.playing;
  // 讀取中（杜杜龍 2026-12-04）：按下播放後，影片還沒開始播之前，這一列的播放鈕換成讀取中瓢蟲（和影片下方控制列同一個動畫）。
  const loading = state ? !state.playing && state.loading : !live && ((mine && s.loading) || (!mine && !s.error));
  // 「播放過」只在同一次載入（loadId）內有效：換章節、關閉播放後自動歸零，不會把上一堂的狀態帶過來。
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!live) {
      t.setValue(0); // 沒在播：動畫停住，回到原本大小
      return;
    }
    const loop = Animated.loop(Animated.timing(t, { toValue: 1, duration: 1200, easing: Easing.inOut(Easing.sin), useNativeDriver: false }));
    loop.start();
    return () => loop.stop();
  }, [t, live]);
  // 0 → 0.5 → 1：縮放 1 → 1.14 → 1、透明度 1 → 0.6 → 1（只有一個小圖示，用 JS 驅動；網頁上 useNativeDriver:true 實測不會動）
  const scale = t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.14, 1] });
  const opacity = t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.6, 1] });
  if (face) {
    // 2026-12-21 杜杜龍：播放中、暫停都維持原本的大頭照，中間疊一個沒有圓底的播放／暫停符號（白色加陰影，在照片上也看得清楚），一樣有呼吸動畫。
    const glyph = Math.round(size * 0.55);
    return (
      <View accessibilityLabel={loading ? "讀取中" : live ? "正在播放" : "已暫停"}>
        {face}
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "flex-start" }]}>
          <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
            {loading ? (
              <LoadingLadybug size={glyph} />
            ) : (
              <Animated.View style={{ transform: [{ scale }], opacity }}>
                <Ionicons name={live ? "pause" : "play"} size={iconSizeFor(glyph)} color="#fff" style={{ textShadowColor: "rgba(0,0,0,0.75)", textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } } as object} />
              </Animated.View>
            )}
          </View>
        </View>
      </View>
    );
  }
  if (loading) {
    return (
      <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }} accessibilityLabel="讀取中">
        <LoadingLadybug size={size} />
      </View>
    );
  }
  return (
    <Animated.View style={{ transform: [{ scale }], opacity }} accessibilityLabel={live ? "正在播放" : "已暫停"}>
      <Ionicons name={live ? "pause-circle" : "play-circle"} size={iconSizeFor(size)} color={color ?? c.accent} />
    </Animated.View>
  );
}
