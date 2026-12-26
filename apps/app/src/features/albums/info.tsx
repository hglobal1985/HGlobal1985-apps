/** 照片資訊：用在哪裡、日期、誰上傳、圖上的字。沒有資料的列不寫。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { go } from "@kit/layers";
import { copyText, IconButton, ListRow, Loading, Text, useSheetDismiss } from "@kit/ui";
import { count } from "@shared/text.ts";
import type { ShotInfo } from "@shared/walk/album.ts";

export default function Info({ data: d }: { data?: ShotInfo }) {
  const { c, sp } = useTheme();
  const close = useSheetDismiss();
  if (!d) return <Loading />;
  const from = d.from;
  const seen = [d.views ? `${count(d.views)} 次點閱` : "", d.likes ? `${count(d.likes)} 人喜歡` : ""].filter(Boolean).join("・");
  return (
    <View style={{ gap: sp(10) }}>
      {from ? <ListRow icon="images-outline" title={from.title} subtitle="這張照片用在這裡，按了過去看" onPress={() => close(() => go(from.path))} /> : null}
      <View>
        {[...d.lines, ...(seen ? ([["看過的人", seen]] as [string, string][]) : []), ...d.fields].map(([name, value], i) => (
          <View key={`${name}-${i}`} style={{ flexDirection: "row", gap: sp(12), paddingVertical: sp(9), borderBottomWidth: 1, borderColor: c.border }}>
            <Text tone="muted" style={{ width: sp(84) }}>
              {name}
            </Text>
            <Text style={{ flex: 1 }}>{value}</Text>
          </View>
        ))}
      </View>
      {d.text ? (
        <View style={{ gap: sp(4) }}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Text bold style={{ flex: 1 }}>
              圖上的字
            </Text>
            <IconButton icon="copy-outline" label="複製圖上的字" onPress={() => void copyText(d.text)} />
          </View>
          <Text>{d.text}</Text>
        </View>
      ) : null}
      {d.scene ? <Text tone="muted">{`畫面：${d.scene}`}</Text> : null}
    </View>
  );
}
