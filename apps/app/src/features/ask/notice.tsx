/** 後台寫的公告：固定在「問 AI」聊天室最上面。長的先收成三行，按一下看全部。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Icon, Press, Text } from "@kit/ui";

export function AskNotice({ text }: { text: string }) {
  const { c, sp } = useTheme();
  const [open, setOpen] = useState(false);
  const long = text.length > 75 || text.split("\n").length > 3;
  return (
    <Press label={long ? `公告，按一下${open ? "收起" : "看全部"}` : "公告"} aria-expanded={long ? open : undefined} squeeze="row" onPress={() => (long ? setOpen(!open) : undefined)} style={{ flexDirection: "row", gap: sp(10), paddingHorizontal: sp(14), paddingVertical: sp(10), backgroundColor: c.surface, borderBottomWidth: 1, borderColor: c.border }}>
      {/* 圖示下面寫「公告」，整塊的字和圖示同一個色系（杜杜龍 2026-12-28）。 */}
      <View style={{ alignItems: "center", justifyContent: "center", gap: 2 }}>
        <Icon name="megaphone-outline" size={24} color={c.accentText} />
        <Text variant="caption" bold tone="accent">
          公告
        </Text>
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text variant="callout" tone="accent" lines={long && !open ? 3 : undefined}>
          {text}
        </Text>
        {long ? (
          <Text variant="caption" bold tone="accent">
            {open ? "收起" : "顯示全部"}
          </Text>
        ) : null}
      </View>
    </Press>
  );
}
