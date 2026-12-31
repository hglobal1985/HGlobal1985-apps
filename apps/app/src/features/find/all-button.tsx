/**
 * 「全部」：每一區的標題右邊、打開一格以後的右上角、搜尋結果的每一區，都是同一顆（杜杜龍 2026-12-27：不寫字、要很容易注意到）。
 * 一疊小卡片加箭頭，用那一區的顏色填滿；隔一陣子小卡片會輕輕攤開一下（packages/kit/src/theme/kit.css 的 hg-fan，減少動態時不動）。
 */
import { View } from "react-native";
import { shadow, useTheme } from "@kit/theme";
import { Icon, Press, Text } from "@kit/ui";

/** 三張小卡片由後到前：[往右幾點, 轉幾度, 多清楚, 攤開時往哪邊]。 */
const CARDS = [[0, -14, 0.5, "l"], [7, 0, 0.78, "m"], [14, 14, 1, "r"]] as const;
/** 左上角的「返回」：和右邊那一顆同一種膠囊、同一個顏色、一樣高，圓圈在左邊（杜杜龍 2026-12-31：兩邊要統一）。 */
export function BackButton({ ink, onPress }: { ink: string; onPress: () => void }) {
  const { c, dark, sz } = useTheme();
  const paper = dark ? c.background : c.textOnAccent;
  const k = Math.min(sz(10) / 10, 1.3);
  return (
    <Press onPress={onPress} label="返回" style={{ minWidth: 48, minHeight: Math.max(48, sz(46)), alignItems: "center", justifyContent: "center", paddingHorizontal: 4 }}>
      <View style={{ height: 36 * k, flexDirection: "row", alignItems: "center", gap: 6 * k, paddingLeft: 4 * k, paddingRight: 12 * k, borderRadius: 13 * k, backgroundColor: ink, boxShadow: shadow.float }}>
        <View style={{ width: 28 * k, height: 28 * k, borderRadius: 14 * k, alignItems: "center", justifyContent: "center", backgroundColor: paper }}>
          <Icon name="ph-arrow-left-bold" size={18 * k} fixed color={ink} />
        </View>
        <Text bold fixed style={{ color: paper, fontSize: 16 * k, lineHeight: 22 * k }}>
          返回
        </Text>
      </View>
    </Press>
  );
}
type Props = { /** 哪一區、哪一格的全部：讀給看不到畫面的人聽。 */ name: string; /** 那一區的顏色。 */ ink: string; href?: string; onPress?: () => void };
export function AllButton({ name, ink, href, onPress }: Props) {
  const { c, dark, sz } = useTheme();
  const paper = dark ? c.background : c.textOnAccent;
  // 平板、字放大時跟著變大，但不要比標題還搶眼。
  const k = Math.min(sz(10) / 10, 1.3);
  return (
    <Press href={href} onPress={onPress} label={`${name}，全部`} style={{ minWidth: 48, minHeight: Math.max(48, sz(46)), alignItems: "center", justifyContent: "center", paddingHorizontal: 4 }}>
      <View style={{ height: 36 * k, flexDirection: "row", alignItems: "center", gap: 7 * k, paddingLeft: 9 * k, paddingRight: 4 * k, borderRadius: 13 * k, backgroundColor: ink, boxShadow: shadow.float }}>
        <View style={{ width: 35 * k, height: 25 * k }}>
          {CARDS.map(([x, turn, seen, way]) => (
            <View key={way} style={{ position: "absolute", left: x * k, top: 3 * k, transform: [{ rotate: `${turn}deg` }] }}>
              <View {...({ dataSet: { fan: way } } as object)} style={{ width: 21 * k, height: 19 * k, borderRadius: 5 * k, borderWidth: 1.5 * k, borderColor: ink, backgroundColor: paper, opacity: seen }} />
            </View>
          ))}
        </View>
        <View style={{ width: 28 * k, height: 28 * k, borderRadius: 14 * k, alignItems: "center", justifyContent: "center", backgroundColor: paper }}>
          <Icon name="ph-arrow-right-bold" size={18 * k} fixed color={ink} />
        </View>
      </View>
    </Press>
  );
}
