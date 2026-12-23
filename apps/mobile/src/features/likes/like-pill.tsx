import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import type { Lesson } from "@/api/client";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { UI_SCALE } from "@/theme/ui-scale";
import { AppText } from "@/ui";
import { neverRotateHint, useRotateHintBar } from "@/features/player/rotate-hint";
import { useLike } from "./like-store";

/** 讚的大拇指（短影音、課程頁、Line雲端頻道同一款）。 */
export function ThumbIcon({ on, size = 30, color = "#fff", fill }: { on: boolean; size?: number; color?: string; /** 按過時裡面的顏色（預設同外框）。 */ fill?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={on ? (fill ?? color) : "none"} stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M7 10v12M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
    </Svg>
  );
}

export const countText = (n: number) => (n >= 10000 ? `${Math.round(n / 1000) / 10}萬` : String(n));

/**
 * 教材的讚膠囊（杜杜龍 2026-12-23 選「甲款」）：大拇指＋讚數；按過＝實心綠底，0 個讚只有大拇指。會員、訪客都能按，再按一次收回。
 * 全站教材列右下角、播放器下方都用這一顆，要改長相只改這裡。
 */
export function LikePill({ lesson, big }: { lesson: Pick<Lesson, "id" | "title" | "likes" | "liked">; /** 播放器下方：大一點。 */ big?: boolean }) {
  const { c } = useTheme();
  const { on, n, toggle } = useLike(lesson.id, lesson);
  const color = on ? c.textOnAccent : c.accentText;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={`${on ? "收回讚" : "按讚"}：${lesson.title}，目前 ${n} 個讚`}
      hitSlop={big ? { top: 6, bottom: 6, left: 6, right: 6 } : { top: 6, bottom: 8, left: 10, right: 4 }}
      onPress={toggle}
      // 右下角浮動鈕（回到頁首、留言）停下來時會讓開有這個記號的鈕（ui/scroll-top.tsx，杜杜龍 2026-12-23）。
      {...({ dataSet: { floatAvoid: "" } } as object)}
      style={({ pressed }) => [big ? styles.big : styles.pill, { borderColor: c.accent, backgroundColor: on ? c.accent : c.surface }, pressed && { opacity: 0.6 }]}
    >
      <ThumbIcon on={on} size={px(big ? 20 : 15)} color={color} />
      {n > 0 ? (
        <Text style={[big ? styles.bigText : styles.text, { color }]} {...({ dataSet: { noScale: "" } } as object)}>
          {countText(n)}
        </Text>
      ) : big ? (
        <Text style={[styles.bigText, { color }]} {...({ dataSet: { noScale: "" } } as object)}>
          讚
        </Text>
      ) : null}
    </Pressable>
  );
}

/** 播放器下方一列（杜杜龍 2026-12-23）：左邊正在播的那一筆教材名稱，右邊讚膠囊。 */
export function NowLikeBar({ lesson }: { lesson: Lesson }) {
  const { c } = useTheme();
  const hint = useRotateHintBar(); // 直式開始播影片的前 3 秒，教材名稱的位置改寫「轉橫式會自動全螢幕」（不蓋住影片、高度不變）
  return (
    <View style={[styles.bar, { backgroundColor: c.surface, borderBottomColor: c.border }]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="headline" numberOfLines={2} style={{ opacity: hint ? 0 : 1 }}>
          {lesson.title}
        </AppText>
        {hint ? (
          <View style={styles.hint} accessibilityLiveRegion="polite">
            <AppText variant="callout" numberOfLines={1} style={{ flexShrink: 1, fontWeight: "700" }}>
              轉橫式會自動全螢幕
            </AppText>
            <Pressable accessibilityRole="button" onPress={neverRotateHint} hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}>
              <AppText variant="callout" style={{ color: c.accentText, fontWeight: "700", textDecorationLine: "underline" }}>
                不再提醒
              </AppText>
            </Pressable>
          </View>
        ) : null}
      </View>
      <LikePill lesson={lesson} big />
    </View>
  );
}

/** 平板跟著介面倍數放大（手機 1 倍不變）。 */
const px = (n: number) => Math.round(n * UI_SCALE);
export const PILL_H = px(26);

const styles = StyleSheet.create({
  pill: { height: PILL_H, minWidth: px(40), borderRadius: px(13), borderWidth: 1, paddingHorizontal: px(9), flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4 },
  text: { fontSize: px(13), lineHeight: px(16), fontWeight: "700" },
  big: { height: px(36), minWidth: px(64), borderRadius: px(18), borderWidth: 1.5, paddingHorizontal: px(14), flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  bigText: { fontSize: px(15), lineHeight: px(19), fontWeight: "800" },
  hint: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, flexDirection: "row", alignItems: "center", gap: space.md },
  bar: { flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
});
