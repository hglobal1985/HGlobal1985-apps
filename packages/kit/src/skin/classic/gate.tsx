/** 大門：磚牆、兩扇綠門，下面三顆登入。 */
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLayout } from "../../theme/layout.ts";
import { useTheme } from "../../theme/theme.tsx";
import { shadow } from "../../theme/tokens.ts";
import { Button } from "../../ui/button.tsx";
import { Icon } from "../../ui/icon";
import { Pill } from "../../ui/pill.tsx";
import { Press } from "../../ui/press";
import { Spinner } from "../../ui/spinner";
import { Text } from "../../ui/text.tsx";
import type { Provider } from "../../session/core.ts";
import { useSkin } from "../skin.tsx";
import type { GateProps } from "../types.ts";
import { GateArt } from "./gate-art.tsx";

/** 三家登入各自規定的顏色，不能跟著佈景改。 */
const BRAND: Record<Provider, { bg: string; ink: string; line?: string; icon: "hg-line" | "logo-google" | "logo-apple" }> = {
  line: { bg: "#06C755", ink: "#FFFFFF", icon: "hg-line" },
  google: { bg: "#FFFFFF", ink: "#1F1F1F", line: "#747775", icon: "logo-google" },
  apple: { bg: "#000000", ink: "#FFFFFF", line: "#5F6B63", icon: "logo-apple" },
};
export default function Gate({ last, ways, going, onPick, onSkip, onHelp, note }: GateProps) {
  const { c, sz, sp } = useTheme();
  const { say } = useSkin();
  const { large, height } = useLayout();
  const safe = useSafeAreaInsets();
  const list = [...ways].sort((a, b) => Number(b.id === last) - Number(a.id === last));
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.background }} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
      <GateArt height={Math.max(300, Math.min(height * 0.52, large ? 520 : 440)) + safe.top} />
      <View style={{ flex: 1, alignSelf: "center", width: "100%", maxWidth: 460, marginTop: -26, padding: sp(18), paddingBottom: safe.bottom + sp(18), gap: sp(12), backgroundColor: c.surface, borderTopLeftRadius: 26, borderTopRightRadius: 26, borderRadius: large ? 26 : undefined, boxShadow: shadow.float }}>
        <View style={{ alignItems: "center", gap: 2, paddingBottom: sp(4) }}>
          <Text variant="display" center role="heading">
            {say.gateTitle}
          </Text>
          <Text tone="muted" center>
            {say.gateSub}
          </Text>
        </View>
        {note ? (
          <Text tone="danger" center role="alert">
            {note}
          </Text>
        ) : null}
        {list.map((w) => {
          const b = BRAND[w.id];
          return (
            <Press key={w.id} onPress={() => onPick(w.id)} disabled={!!going} label={`用 ${w.label} 進來`} style={{ minHeight: sz(56), borderRadius: 16, borderWidth: b.line ? 1 : 0, borderColor: b.line, backgroundColor: b.bg, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: sp(10), opacity: going && going !== w.id ? 0.5 : 1 }}>
              {going === w.id ? <Spinner size={24} color={b.ink} /> : <Icon name={b.icon} size={26} color={b.ink} />}
              <Text bold style={{ color: b.ink, fontSize: 18 }}>
                用 {w.label} 進來
              </Text>
              {w.id === last ? (
                <View style={{ position: "absolute", right: 10, top: -10 }}>
                  <Pill label="上次用這個" tone="gold" />
                </View>
              ) : null}
            </Press>
          );
        })}
        <Text variant="callout" tone="muted" center>
          第一次來也是按這裡，不用註冊、不用記密碼。這支手機進來一次，以後打開就是了。
        </Text>
        <View style={{ flexDirection: "row", justifyContent: "center", gap: sp(8) }}>
          {onHelp ? <Button label="幫長輩進來" variant="ghost" icon="ph-hand-heart" onPress={onHelp} /> : null}
          <Button label="先隨便看看" variant="ghost" onPress={onSkip} />
        </View>
      </View>
    </ScrollView>
  );
}
