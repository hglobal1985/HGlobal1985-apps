/** 正在唸回答的時候，聊天室固定多一排「停止唸」：捲到哪裡都按得到，也不蓋住字（杜杜龍 2026-12-28）。 */
import { useTheme } from "@kit/theme";
import { Icon, Press, Text } from "@kit/ui";
import { stopReading, useAnyReading } from "./read-aloud";

export function StopReading() {
  const { c, sp } = useTheme();
  if (!useAnyReading()) return null;
  return (
    <Press label="停止唸" onPress={stopReading} style={{ alignSelf: "center", marginTop: sp(6), minHeight: 44, flexDirection: "row", alignItems: "center", gap: sp(6), paddingHorizontal: sp(16), borderRadius: 22, backgroundColor: c.surface, borderWidth: 1, borderColor: c.accent }}>
      <Icon name="stop" size={20} color={c.accent} />
      <Text variant="callout" bold tone="accent">
        停止唸
      </Text>
    </Press>
  );
}
