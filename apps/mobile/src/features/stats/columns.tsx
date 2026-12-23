import { useState } from "react";
import { Pressable, View } from "react-native";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Card } from "@/ui";

/** 後台統計共用的直條圖（全站統計總覽、額度與花費）：單一品牌綠、一次只畫一項；手機沒有滑鼠移過去，一律「點一下看數字」。 */
export type ColRow = { key: string; n: number; tip: string };
/** 「12/24」 */
export const md = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
/** 橫軸日期：只標頭、中間、尾三個（窄長條放不下每天的日期）。 */
export const axisDays = (days: string[]) => (days.length <= 1 ? days.map(md) : days.length <= 7 ? days.map(md) : [days[0]!, days[Math.floor((days.length - 1) / 2)]!, days[days.length - 1]!].map(md));
/** 直條圖（時間順序）：點一下某一條，上方顯示那一格的完整數字；再點一次取消。 */
export function Columns({ title, note, data, bare, summary, axis }: { title?: string; note?: string; data: ColRow[]; bare?: boolean; summary?: string; axis: string[] }) {
  const { c } = useTheme();
  const [pick, setPick] = useState<string | null>(null);
  const max = Math.max(1, ...data.map((d) => d.n));
  const H = 130;
  const shown = data.find((d) => d.key === pick);
  const body = (
    <>
      {title ? <AppText variant="headline">{title}</AppText> : null}
      {note ? <AppText variant="caption" tone="muted">{note}</AppText> : null}
      <AppText variant="callout" style={{ fontWeight: "700", minHeight: 22 }}>
        {shown ? shown.tip : summary ?? "點一下長條看數字"}
      </AppText>
      <View style={{ flexDirection: "row", alignItems: "flex-end", height: H + 4, gap: data.length > 40 ? 1 : 2 }}>
        {data.map((d) => {
          const h = d.n ? Math.max(3, (d.n / max) * H) : 0;
          const on = pick === d.key;
          return (
            <Pressable key={d.key} accessibilityRole="button" accessibilityLabel={d.tip} onPress={() => setPick(on ? null : d.key)} style={{ flex: 1, alignItems: "center", justifyContent: "flex-end", height: H + 4 }}>
              <View style={{ width: "86%", minWidth: 2, height: h, borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: on ? c.text : c.accent }} />
              <View style={{ height: 1, alignSelf: "stretch", backgroundColor: c.border }} />
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: "row", justifyContent: axis.length === 1 ? "center" : "space-between" }}>
        {axis.map((a, i) => (
          <AppText key={i} variant="caption" tone="muted" style={{ fontSize: 11 }}>
            {a}
          </AppText>
        ))}
      </View>
    </>
  );
  return bare ? <View style={{ gap: space.xs }}>{body}</View> : <Card style={{ gap: space.sm }}>{body}</Card>;
}
