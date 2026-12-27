/** 左側欄最下面：我是誰、管理中心（有職務的人才有）。 */
import { View } from "react-native";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Avatar, Icon, Press, Text } from "@kit/ui";

export function SideFoot({ onOpen, ink }: { onOpen: (href: string) => void; /** 佈景把左側欄換了底色：字和圖示用這個顏色。 */ ink?: string }) {
  const { c, sp, sz } = useTheme();
  const { state, viewer } = useSession();
  const tint = ink ? { color: ink } : undefined;
  const row = { flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: sz(48), paddingHorizontal: sp(10), borderRadius: 12 } as const;
  if (!viewer)
    return state === "guest" ? (
      <Press squeeze="row" onPress={() => onOpen("/gate")} style={{ ...row, borderWidth: 1, borderColor: ink ?? c.border }}>
        <Icon name="person-circle" size={24} color={ink ?? c.accentText} />
        <Text bold style={tint}>登入</Text>
      </Press>
    ) : null;
  return (
    <View style={{ gap: sp(4) }}>
      {viewer.roles.length ? (
        <Press squeeze="row" onPress={() => onOpen("/admin")} style={row}>
          <Icon name="shield-checkmark" size={24} color={ink ?? c.accentText} />
          <Text bold style={tint}>管理中心</Text>
        </Press>
      ) : null}
      <Press squeeze="row" onPress={() => onOpen("/me")} style={row}>
        <Avatar name={viewer.name} src={viewer.avatar} size={36} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text bold lines={1} style={tint}>
            {viewer.name}
          </Text>
          {viewer.rankName ? (
            <Text variant="caption" tone="muted" lines={1} style={tint}>
              {viewer.rankName}
            </Text>
          ) : null}
        </View>
      </Press>
    </View>
  );
}
