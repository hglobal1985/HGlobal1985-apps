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
      <Icon name="megaphone-outline" size={20} color={c.accent} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text variant="callout" lines={long && !open ? 3 : undefined}>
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
