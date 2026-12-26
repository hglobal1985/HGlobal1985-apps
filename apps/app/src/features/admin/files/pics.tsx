/** 檔案和標籤的小圖。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { fromPic, Icon, Img, Text } from "@kit/ui";
import type { DepotFile, DepotTag } from "@shared/depot.ts";
import { fileIcon } from "../../studio/pics.ts";

/** 檔案的第一頁或影片畫面；還沒有的用種類的圖示。 */
export function FilePic({ f, w = 72 }: { f: Pick<DepotFile, "pic" | "kind">; w?: number }) {
  const { sz, tint } = useTheme();
  const [icon, color] = fileIcon(f.kind);
  const mark = (
    <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }}>
      <Icon name={icon} size={Math.round(w * 0.42)} color={tint(color)} />
    </View>
  );
  return (
    <View style={{ width: sz(w), height: Math.round(sz(w) * 0.72), flexShrink: 0 }}>
      <Img {...fromPic(f.pic)} w={w} fill radius={10} fallback={mark} />
    </View>
  );
}
/** 標籤：自己的圖（後面墊底色）＞圖示＞名字的第一個字。 */
export function TagPic({ t, w = 48 }: { t: Pick<DepotTag, "pic" | "bg" | "emoji" | "name">; w?: number }) {
  const { c, sz } = useTheme();
  const mark = (
    <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }}>
      <Text fixed bold tone="muted" style={{ fontSize: sz(w) * 0.46, lineHeight: sz(w) * 0.62 }}>
        {t.emoji || t.name.slice(0, 1)}
      </Text>
    </View>
  );
  return (
    <View style={{ width: sz(w), height: sz(w), flexShrink: 0, borderRadius: 14, overflow: "hidden", borderWidth: 1, borderColor: c.border, backgroundColor: (t.pic && t.bg) || c.surfaceMuted }}>
      <Img {...fromPic(t.pic)} w={w} fill fit="contain" clear fallback={mark} />
    </View>
  );
}
