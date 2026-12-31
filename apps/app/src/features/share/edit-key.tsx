/** 「編輯」：實心的紅色膠囊，只有管理的人看得到（杜杜龍 2026-12-29）。課程、系列、品牌的封面和播放中的影片上面都是這一顆。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Icon, Press, Text } from "@kit/ui";

export function EditKey({ label, href, onPress }: { /** 念給看不到的人聽的：「編輯這個系列」。 */ label: string; href?: string; onPress?: () => void }) {
  const { c, sz } = useTheme();
  return (
    // 膠囊 36 高，四周多出來的留白也按得到。
    <Press label={label} href={href} onPress={onPress} style={{ height: 48, justifyContent: "center", paddingHorizontal: 4 }}>
      <View style={{ height: sz(36), flexDirection: "row", alignItems: "center", gap: 5, paddingLeft: 11, paddingRight: 14, borderRadius: 99, backgroundColor: c.dangerFill, borderWidth: 2, borderColor: c.textOnAccent }}>
        <Icon name="pencil" size={17} color={c.textOnAccent} />
        <Text variant="callout" bold fixed lines={1} style={{ fontSize: sz(15), lineHeight: sz(20), color: c.textOnAccent }}>
          編輯
        </Text>
      </View>
    </Press>
  );
}
