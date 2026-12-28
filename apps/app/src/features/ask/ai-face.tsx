/** AI 的頭像：聊天清單、問答都用這一個。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Avatar, Icon, Text } from "@kit/ui";
import type { AskFace } from "@shared/asks.ts";

/** 頭像外面一圈紅色，右下角紅底「AI」：一看就知道不是本人在回。 */
export function AiFace({ face, size = 44 }: { face: AskFace | null; size?: number }) {
  const { c, sz } = useTheme();
  if (!face)
    return (
      <View style={{ width: sz(size), height: sz(size), borderRadius: 99, alignItems: "center", justifyContent: "center", backgroundColor: c.accentSoft }}>
        <Icon name="ph-sparkle-fill" size={size * 0.5} color={c.accentText} />
      </View>
    );
  return (
    <View>
      <Avatar name={face.name} src={face.avatar} size={size} ring={c.dangerFill} />
      <View style={{ position: "absolute", right: -7, bottom: -3, backgroundColor: c.dangerFill, borderRadius: 99, borderWidth: 2, borderColor: c.surface, paddingHorizontal: 6 }}>
        <Text fixed bold style={{ color: c.textOnAccent, fontSize: 12, lineHeight: 16 }}>
          AI
        </Text>
      </View>
    </View>
  );
}
