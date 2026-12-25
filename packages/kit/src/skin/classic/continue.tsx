/** 接著看：大封面、中間黃色進度環的播放鈕，下面標題和「繼續看」。 */
import { View } from "react-native";
import { useLayout } from "../../theme/layout.ts";
import { useTheme } from "../../theme/theme.tsx";
import { Card } from "../../ui/card.tsx";
import { Icon } from "../../ui/icon";
import { Img } from "../../ui/img";
import { ProgressRing } from "../../ui/progress.tsx";
import { Text } from "../../ui/text.tsx";
import type { ContinueProps } from "../types.ts";

export default function Continue({ title, sub, cover, progress, href, onPlay }: ContinueProps) {
  const { c, sp, sz } = useTheme();
  const { width } = useLayout();
  return (
    <Card bare href={onPlay ? undefined : href} onPress={onPlay} label={`繼續看，${title}`}>
      <Img src={cover} w={Math.min(width, 640)} ratio={16 / 9} eager>
        <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }}>
          <View style={{ borderRadius: 999, backgroundColor: c.surface, padding: 3, boxShadow: "0px 2px 10px rgba(0,0,0,0.35)" }}>
            <ProgressRing value={progress} size={66} stroke={6} color={c.gold}>
              <Icon name="play" size={28} color={c.accentText} />
            </ProgressRing>
          </View>
        </View>
      </Img>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12), padding: sp(14) }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="headline" lines={2}>
            {title}
          </Text>
          <Text variant="caption" tone="muted" lines={2}>
            {sub}
          </Text>
        </View>
        <View style={{ minHeight: sz(44), justifyContent: "center", paddingHorizontal: sp(18), borderRadius: 12, backgroundColor: c.accent }}>
          <Text bold tone="onAccent">
            繼續看
          </Text>
        </View>
      </View>
    </Card>
  );
}
