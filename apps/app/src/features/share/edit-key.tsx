/** 「編輯」：實心的紅色膠囊，只有管理的人看得到（杜杜龍 2026-12-29）。課程、系列、品牌的封面和播放中的影片上面都是這一顆。進去以後，同一個位置、同一款變成「退出編輯」（杜杜龍 2026-12-31）。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Icon, type IconName, Press, Text } from "@kit/ui";

type KeyProps = { /** 念給看不到的人聽的：「編輯這個系列」。 */ label: string; href?: string; onPress?: () => void };
export const EditKey = (p: KeyProps) => <Pill {...p} icon="pencil" text="編輯" />;
export const LeaveKey = (p: KeyProps) => <Pill {...p} icon="ph-sign-out-bold" text="退出編輯" />;
function Pill({ label, href, onPress, icon, text }: KeyProps & { icon: IconName; text: string }) {
  const { c, sz } = useTheme();
  return (
    // 膠囊 36 高，四周多出來的留白也按得到。
    <Press label={label} href={href} onPress={onPress} style={{ height: 48, justifyContent: "center", paddingHorizontal: 4 }}>
      <View style={{ height: sz(36), flexDirection: "row", alignItems: "center", gap: 5, paddingLeft: 11, paddingRight: 14, borderRadius: 99, backgroundColor: c.dangerFill, borderWidth: 2, borderColor: c.textOnAccent }}>
        <Icon name={icon} size={17} color={c.textOnAccent} />
        <Text variant="callout" bold fixed lines={1} style={{ fontSize: sz(15), lineHeight: sz(20), color: c.textOnAccent }}>
          {text}
        </Text>
      </View>
    </Press>
  );
}
