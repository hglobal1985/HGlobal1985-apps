/**
 * 靜音時的大提示「按右上角喇叭開聲音」：長相和短影音那一塊一樣（stage/view/css.ts 的 .um），右上角的喇叭同時塗黃。
 * 只是提示，點它不會打開聲音。
 */
import { View } from "react-native";
import { fade, useLayout, useTheme } from "@kit/theme";
import { gacha } from "@kit/theme/tokens.ts";
import { Icon, Text } from "@kit/ui";

export function MuteTip({ small }: { small?: boolean }) {
  const { fs } = useTheme();
  const { width } = useLayout();
  const size = small ? 19 : Math.min(fs(26), width * 0.07);
  return (
    <View role="status" {...({ dataSet: { in: "pop" } } as object)} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: small ? 6 : 12, paddingHorizontal: 16, borderRadius: 22, borderWidth: 3, borderColor: gacha.white, backgroundColor: gacha.tip, boxShadow: `0px 6px 22px ${fade(gacha.ink, 0.5)}`, pointerEvents: "none" }}>
      <Icon name="volume-mute-outline" size={small ? 30 : 50} fixed color={gacha.ink} />
      <Text bold fixed center style={{ color: gacha.ink, fontSize: size, lineHeight: size * 1.3, fontWeight: "900" }}>
        {small ? "按右上角喇叭開聲音" : "按右上角喇叭\n開音樂和音效"}
      </Text>
      <View style={{ alignSelf: "flex-start", transform: [{ rotate: "45deg" }] }}>
        <Icon name="arrow-up" size={small ? 26 : 38} fixed color={gacha.ink} />
      </View>
    </View>
  );
}
