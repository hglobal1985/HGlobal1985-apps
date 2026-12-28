/** 接著看：大封面、中間黃色進度環的播放鈕，下面標題和「繼續看」。平板直式改成左圖右字：整個寬度放一張圖會佔掉半個畫面（杜杜龍 2026-12-27）。 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { useLayout } from "../../theme/layout.ts";
import { useTheme } from "../../theme/theme.tsx";
import { Card } from "../../ui/card.tsx";
import { Icon } from "../../ui/icon";
import { Img } from "../../ui/img";
import { TextCover } from "../../ui/text-cover.tsx";
import { ProgressRing } from "../../ui/progress.tsx";
import { Text } from "../../ui/text.tsx";
import type { ContinueProps } from "../types.ts";

export default function Continue(p: ContinueProps) {
  return <ContinueView {...p} />;
}
/** 別款佈景的裝飾：ring 播放鈕外面一圈、over 蓋在封面上的（都按不到）。 */
export function ContinueView({ title, sub, cover, progress, href, onPlay, ring, over }: ContinueProps & { ring?: ReactNode; over?: ReactNode }) {
  const { c, sp, sz, big } = useTheme();
  const { width, large, split } = useLayout();
  const row = large && !split && !big;
  return (
    <Card bare href={onPlay ? undefined : href} onPress={onPlay} label={`繼續看，${title}`}>
      <View style={row ? { flexDirection: "row" } : null}>
        <Img src={cover} w={Math.min(width, 640)} ratio={16 / 9} eager fallback={<TextCover title="" w={Math.min(width, 640)} h={200} />} style={row ? { width: "44%" } : null}>
          <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }}>
            {ring}
            <View style={{ borderRadius: 999, backgroundColor: c.surface, padding: 3, boxShadow: "0px 2px 10px rgba(0,0,0,0.35)" }}>
              <ProgressRing value={progress} size={66} stroke={6} color={c.gold}>
                <Icon name="play" size={28} color={c.accentText} />
              </ProgressRing>
            </View>
          </View>
          {over}
        </Img>
        <View style={row ? { flex: 1, minWidth: 0, justifyContent: "center", gap: sp(10), padding: sp(14) } : { flexDirection: "row", alignItems: "center", gap: sp(12), padding: sp(14) }}>
          <View style={row ? null : { flex: 1, minWidth: 0 }}>
            <Text variant="headline" lines={2}>
              {title}
            </Text>
            <Text variant="caption" tone="muted" lines={2}>
              {sub}
            </Text>
          </View>
          <View style={{ minHeight: sz(44), alignItems: "center", justifyContent: "center", paddingHorizontal: sp(18), borderRadius: 12, backgroundColor: c.accent }}>
            <Text bold tone="onAccent">
              繼續看
            </Text>
          </View>
        </View>
      </View>
    </Card>
  );
}
