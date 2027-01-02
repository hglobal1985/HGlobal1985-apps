/** 大門：磚牆和兩扇綠門，下面白色面板放登入。第一顆最大（上次用的、或這支手機最常用的），其他兩顆並排。 */
import type { ReactNode } from "react";
import { ScrollView, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Provider } from "../../session/core.ts";
import { useTheme } from "../../theme/theme.tsx";
import { shadow } from "../../theme/tokens.ts";
import { fitLine } from "../../ui/fit-line.ts";
import { LoginMark } from "../../ui/login-mark.tsx";
import { Press } from "../../ui/press";
import { Spinner } from "../../ui/spinner";
import { Text } from "../../ui/text.tsx";
import { useSkin } from "../skin.tsx";
import type { GateProps } from "../types.ts";
import { GateArt } from "./gate-art.tsx";

/** 三家登入規定的底色，不能跟著佈景改。 */
const BIG: Record<Provider, { bg: string; ink: string; line?: string }> = {
  line: { bg: "#06C755", ink: "#FFFFFF" },
  google: { bg: "#FFFFFF", ink: "#1F1F1F", line: "#747775" },
  apple: { bg: "#000000", ink: "#FFFFFF" },
};
export default function Gate(p: GateProps) {
  return <GateView {...p} />;
}
/** 別款佈景可以改的：night 固定晚上的磚牆（標題改成白字）、tint 標題的顏色、shade 標題四周的影子、over 畫在門上的裝飾、back 牆前面飄過的東西。 */
export type GateDeco = { night?: boolean; tint?: string; shade?: string; over?: ReactNode; back?: ReactNode };
export function GateView({ last, ways, going, onPick, onSkip, note, lead, night, tint, shade, over, back }: GateProps & GateDeco) {
  const { c, dark, sz, sp, fs } = useTheme();
  const { say } = useSkin();
  const { width, height } = useWindowDimensions();
  const safe = useSafeAreaInsets();
  const [first, ...rest] = [...ways].sort((a, b) => Number(b.id === last) - Number(a.id === last));
  /** 手機橫放：上下放不下，面板改放右邊。 */
  const flat = height < 520 && width > height;
  const card = flat || width >= 600;
  if (!first) return null;
  const big = BIG[first.id];
  const ink = { color: tint ?? (night ? "#FFFFFF" : c.accentText), ...(shade ? { textShadow: shade } : {}) } as object;
  /** 小按鈕裡的名字最多多寬：字放很大時縮小一點，標誌才不會被擠扁。 */
  const room = ((flat ? 380 : card ? Math.min(sz(460), width) : width) - sp(40) - sp(10) * (rest.length - 1)) / Math.max(1, rest.length) - sz(26) - sp(8) - 16;
  return (
    <View style={{ flex: 1, backgroundColor: c.background, overflow: "hidden" }}>
      <GateArt width={flat ? width - 396 : width} height={height} open={!!going} night={night} over={over} />
      {back}
      <View style={{ position: "absolute", left: 0, right: flat ? 396 : 0, top: safe.top + (height < 700 ? 10 : 26), alignItems: "center", opacity: going ? 0 : 1 }}>
        <Text role="heading" aria-level={1} center style={[ink, { fontSize: 31, lineHeight: 40, fontWeight: "800" }]}>
          {say.gateTitle}
        </Text>
        <Text center bold={!!shade} style={ink}>
          {say.gateSub}
        </Text>
      </View>
      <View style={[{ position: "absolute", zIndex: 1, backgroundColor: c.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, boxShadow: shadow.float }, flat ? { right: 16, width: 380, top: 16, bottom: 16, borderRadius: 28 } : card ? { alignSelf: "center", left: "50%", marginLeft: -sz(230), width: sz(460), maxWidth: "100%", bottom: safe.bottom + 32, borderRadius: 28 } : { left: 0, right: 0, bottom: 0, maxHeight: height - safe.top - 24 }]}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: sp(20), paddingBottom: sp(12) + (card ? 0 : safe.bottom) }} keyboardShouldPersistTaps="handled">
          {lead ? <View style={{ paddingBottom: sp(16) }}>{lead}</View> : null}
          {note ? (
            <Text tone="danger" bold center role="alert" style={{ paddingBottom: sp(14) }}>
              {note}
            </Text>
          ) : null}
          <Press onPress={() => onPick(first.id)} disabled={!!going} label={`用 ${first.label} 進來${first.id === last ? "（上次用這個）" : ""}`} style={{ minHeight: sz(58), borderRadius: 16, borderWidth: big.line ? 1 : 0, borderColor: big.line, backgroundColor: big.bg, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: sp(10), opacity: going && going !== first.id ? 0.5 : 1 }}>
            {going === first.id ? <Spinner size={26} color={big.ink} /> : <LoginMark via={first.id} size={sz(first.id === "line" ? 36 : 26)} ink={big.ink === "#FFFFFF" ? "#FFFFFF" : "#000000"} plain />}
            <Text bold style={{ color: big.ink, fontSize: 18 }}>
              用 {first.label} 進來
            </Text>
            {first.id === last ? (
              <View style={{ position: "absolute", right: 12, top: -9, paddingHorizontal: 9, paddingVertical: 2, borderRadius: 10, backgroundColor: c.gold }}>
                <Text variant="tiny" style={{ color: c.navPillText }}>
                  上次用這個
                </Text>
              </View>
            ) : null}
          </Press>
          {rest.length ? (
            <View style={{ flexDirection: "row", gap: sp(10), marginTop: sp(10) }}>
              {rest.map((w) => (
                <Press key={w.id} onPress={() => onPick(w.id)} disabled={!!going} label={`用 ${w.label} 進來`} style={{ flex: 1, minHeight: sz(52), borderRadius: 16, borderWidth: 1.5, borderColor: c.border, backgroundColor: c.surface, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: sp(8), opacity: going && going !== w.id ? 0.5 : 1 }}>
                  {going === w.id ? <Spinner size={24} color={c.text} /> : <LoginMark via={w.id} size={sz(w.id === "line" ? 26 : 22)} ink={dark ? "#FFFFFF" : "#000000"} />}
                  <Text bold fixed style={{ fontSize: fitLine(w.label, room, fs(17), 12) }}>
                    {w.label}
                  </Text>
                </Press>
              ))}
            </View>
          ) : null}
          <Text variant="callout" tone="muted" center style={{ marginTop: sp(12) }}>
            第一次來也是按這裡，不用註冊、不用記密碼。{"\n"}這支手機進來一次，以後打開就是了。
          </Text>
          <Press onPress={onSkip} disabled={!!going} style={{ minHeight: sz(46), alignItems: "center", justifyContent: "center", marginTop: sp(4) }}>
            <Text bold tone="accent">
              先隨便看看
            </Text>
          </Press>
        </ScrollView>
      </View>
    </View>
  );
}
