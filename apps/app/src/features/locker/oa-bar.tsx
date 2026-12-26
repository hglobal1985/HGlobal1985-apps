/** 官方 LINE：還沒加好友的紅框提醒，和「打開官方帳號」那一列。雲端檔案、聊天的 AI助理(LINE) 共用。 */
import { View } from "react-native";
import { openOutside } from "@kit/layers";
import { useLayout, useTheme } from "@kit/theme";
import { Button, Icon, Press, QrCode, Text } from "@kit/ui";
import type { LineMine } from "@shared/line.ts";

/** 電腦、平板旁邊多一個行動條碼，用手機掃就好。 */
export function AddFriend({ url, tone = "primary" }: { url: string; tone?: "primary" | "register" }) {
  const { large } = useLayout();
  return (
    <View style={{ gap: 10, alignItems: "center" }}>
      <Button fullWidth variant={tone} icon="person-add" label="加官方帳號好友" onPress={() => openOutside(url)} />
      {large ? (
        <>
          <QrCode text={url} size={168} label="官方 LINE 的行動條碼" />
          <Text tone="muted">用手機的 LINE 掃描</Text>
        </>
      ) : null}
    </View>
  );
}
export function OaBar({ line }: { line: Pick<LineMine, "bound" | "add" | "lost"> }) {
  const { c, sp } = useTheme();
  if (!line.bound) return null;
  return (
    <View style={{ gap: sp(10) }}>
      {line.lost && line.add ? (
        <View style={{ gap: sp(10), padding: sp(14), borderRadius: 14, borderWidth: 2, borderColor: c.danger, backgroundColor: c.dangerSoft }}>
          <Text variant="headline" bold>
            還沒加官方帳號好友
          </Text>
          <Text>從 LINE 傳的照片、影片和檔案目前收不到。加好友以後，就能直接用 LINE 傳進來。</Text>
          <AddFriend url={line.add} tone="register" />
        </View>
      ) : null}
      {line.add ? (
        <Press squeeze="row" label="已綁定 LINE，打開官方帳號" onPress={() => openOutside(line.add!)} style={{ flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: 48, borderRadius: 14, paddingHorizontal: sp(14), backgroundColor: c.accentSoft }}>
          <Icon name="chatbubble-ellipses" size={22} color={c.accentText} />
          <Text bold tone="accent" style={{ flex: 1 }}>
            已綁定 LINE・打開官方帳號
          </Text>
          <Icon name="chevron-forward" size={20} color={c.accentText} />
        </Press>
      ) : null}
    </View>
  );
}
