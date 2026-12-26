/** 徽章的圖：小樹苗獎章（下面兩片葉子），中間是每一枚自己的符號；「@amway」是安麗官方影片的那一種。還沒拿到的是灰的。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Img, Text } from "@kit/ui";
import { Circle, Path, Svg } from "@kit/ui/svg";

export function BadgeMark({ icon, level = 1, got = true, size = 48 }: { icon: string; level?: 1 | 2 | 3; got?: boolean; size?: number }) {
  const { c, sz } = useTheme();
  const px = sz(size);
  // 難度越高，外圈越亮：綠、琥珀、金。
  const ring = !got ? c.border : level === 3 ? c.gold : level === 2 ? c.warning : c.accent;
  const leaf = got ? c.accent : c.border;
  return (
    <View aria-hidden style={{ width: px, height: px, alignItems: "center" }}>
      <Svg width={px} height={px} viewBox="0 0 48 48" style={{ position: "absolute" } as object}>
        <Path d="M23 38C14 37 9 41 6 47c8 1 15-1 17-9Z" fill={leaf} />
        <Path d="M25 38c9-1 14 3 17 9-8 1-15-1-17-9Z" fill={leaf} />
        <Circle cx={24} cy={21} r={19.5} fill={got ? c.surface : c.surfaceMuted} stroke={ring} strokeWidth={3} />
      </Svg>
      <View style={{ position: "absolute", top: px * 0.4375 - px * 0.3, width: px * 0.6, height: px * 0.6, alignItems: "center", justifyContent: "center", opacity: got ? 1 : 0.4 }}>
        {icon === "@amway" ? (
          <Img src="/badge-amway.webp?v=1" w={64} fill clear fit="contain" radius={px * 0.12} fallback="none" />
        ) : (
          <Text fixed style={{ fontSize: px * 0.42, lineHeight: px * 0.6 }}>
            {icon || "🏅"}
          </Text>
        )}
      </View>
    </View>
  );
}
