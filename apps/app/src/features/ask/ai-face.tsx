/** AI 的頭像：聊天清單、問答都用這一個。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { chatMark } from "@kit/theme/tokens.ts";
import { Avatar, Icon, Text } from "@kit/ui";
import type { AskFace } from "@shared/asks.ts";

/** 頭像外面一圈紅色，右下角紅底「AI」：一看就知道不是本人在回。 */
export function AiFace({ face, size = 44, pinned }: { face: AskFace | null; size?: number; pinned?: boolean }) {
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
      {pinned ? (
        <View aria-label="已釘選" style={{ position: "absolute", left: -4, top: -4, width: sz(19), height: sz(19), borderRadius: 99, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: c.surface, backgroundColor: chatMark.pin }}>
          <View style={{ transform: [{ rotate: "45deg" }] }}>
            <Icon fixed name="pin" size={sz(19) * 0.66} color={c.textOnAccent} />
          </View>
        </View>
      ) : null}
    </View>
  );
}
