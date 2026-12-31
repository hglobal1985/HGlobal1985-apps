/** 課程頁下面：活動資訊（平常收起來）、活動照片。有哪幾項、寫什麼在 @shared/watch/info.ts。 */
import { View } from "react-native";
import type { CoursePage } from "@shared/watch/course.ts";
import { type InfoKey, type InfoRow, infoRows, infoSay } from "@shared/watch/info.ts";
import { useTheme } from "@kit/theme";
import { copyText, FoldCard, fromPic, Icon, type IconName, Img, Press, Section, Text } from "@kit/ui";
import { Shelf } from "@/features/albums/parts.tsx";

const ICON: Record<InfoKey, IconName> = {
  poster: "image-outline", date: "calendar-outline", place: "location-outline", hosts: "business-outline", series: "albums-outline", brands: "pricetag-outline", cats: "grid-outline",
  lessons: "school-outline", price: "cash-outline", who: "eye-outline", look: "eye-outline", download: "download-outline", updated: "time-outline", roster: "people-outline",
};
export function Info({ page, onPoster }: { page: CoursePage; onPoster: () => void }) {
  const rows = infoRows(page);
  if (!rows.length) return null;
  const address = page.place?.address;
  const act = (r: InfoRow) => (r.key === "poster" ? { onPress: onPoster, tip: "expand" as const } : r.key === "place" && address ? { onPress: () => void copyText(address, "已複製地址"), tip: "copy-outline" as const } : r.href ? { href: r.href, tip: "chevron-forward" as const } : {});
  return (
    <FoldCard title="活動資訊" icon="information-circle-outline" sub={infoSay(rows)}>
      {rows.map((r) => (
        <Row key={r.key} row={r} pic={r.key === "poster" ? page.card.edm : null} {...act(r)} />
      ))}
    </FoldCard>
  );
}
/** 上面小字是什麼、下面大字是內容；點得動的右邊有圖示。 */
function Row({ row, pic, onPress, href, tip }: { row: InfoRow; pic: CoursePage["card"]["edm"]; onPress?: () => void; href?: string; tip?: IconName }) {
  const { c, sz, sp } = useTheme();
  const style = { flexDirection: "row", alignItems: "center", gap: sp(12), minHeight: sz(56), paddingVertical: sp(8), paddingHorizontal: sp(8) } as const;
  const inner = (
    <>
      <View style={{ width: sz(28), alignItems: "center" }}>
        {pic ? (
          <View style={{ width: sz(28), height: sz(38), borderRadius: 4, overflow: "hidden" }}>
            <Img {...fromPic(pic)} w={60} fill />
          </View>
        ) : (
          <Icon name={ICON[row.key]} size={22} color={c.accentText} />
        )}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="caption" tone="muted">
          {row.label}
        </Text>
        <Text bold selectable={!onPress && !href}>
          {row.text}
        </Text>
      </View>
      {tip ? <Icon name={tip} size={20} color={c.textMuted} /> : null}
    </>
  );
  if (!onPress && !href) return <View style={style}>{inner}</View>;
  return (
    <Press squeeze="row" onPress={onPress} href={href} label={`${row.label}：${row.text}${row.key === "place" ? "，點一下複製" : ""}`} style={style}>
      {inner}
    </Press>
  );
}
export function Photos({ list }: { list: CoursePage["photos"] }) {
  const { sp } = useTheme();
  if (!list.length) return null;
  return (
    <Section title="活動照片" icon="images-outline" look="plain">
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(12) }}>
        {list.map((x) => (
          <View key={x.path} style={{ width: "47%", flexGrow: 1, maxWidth: 320 }}>
            <Shelf {...x} />
          </View>
        ))}
      </View>
    </Section>
  );
}
