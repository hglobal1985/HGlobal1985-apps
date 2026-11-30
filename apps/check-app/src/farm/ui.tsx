import { MaterialCommunityIcons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { Pressable, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Bob, Drift, Sway } from "./anim";
import { F } from "./palette";

type IconName = keyof typeof MaterialCommunityIcons.glyphMap;
export const Mci = ({ name, size = 24, color = F.text }: { name: string; size?: number; color?: string }) => <MaterialCommunityIcons name={name as IconName} size={size} color={color} />;

/** 木框面板：下面有一條厚厚的陰影，像遊戲的對話框（農場主題）。 */
export function FarmPanel({ children, tone = "cream", style, onPress, gap = 8 }: { children: ReactNode; tone?: "cream" | "wood" | "dirt"; style?: StyleProp<ViewStyle>; onPress?: () => void; gap?: number }) {
  const bg = tone === "wood" ? F.woodLight : tone === "dirt" ? F.dirt : F.cream;
  const body = (
    <View style={{ backgroundColor: F.woodShadow, borderRadius: 14, paddingBottom: 4 }}>
      <View style={{ backgroundColor: bg, borderColor: F.woodDark, borderWidth: 3, borderRadius: 12, padding: 12, gap }}>{children}</View>
    </View>
  );
  if (!onPress) return <View style={style}>{body}</View>;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [style, pressed && { transform: [{ translateY: 2 }] }]}>
      {body}
    </Pressable>
  );
}

/** 金幣（＝分數）。 */
export function Coin({ size = 22 }: { size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: F.gold, borderColor: F.goldDark, borderWidth: Math.max(2, size / 10), alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: F.goldDark, fontWeight: "800", fontSize: size * 0.55, lineHeight: size * 0.7 }}>$</Text>
    </View>
  );
}

export function CoinBadge({ value, label }: { value: number | string; label?: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: F.woodLight, borderColor: F.woodDark, borderWidth: 3, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4 }}>
      <Coin />
      <Text style={{ color: F.text, fontWeight: "800", fontSize: 18 }}>{value}</Text>
      {label ? <Text style={{ color: F.muted, fontSize: 12 }}>{label}</Text> : null}
    </View>
  );
}

/** 作物：種子 → 發芽 → 開花（已送出）→ 結果（老師已通過）。 */
export type CropState = "none" | "draft" | "submitted" | "leader_ok" | "graded" | "returned";
export function Crop({ state, size = 26, sway = true, delay = 0 }: { state: CropState; size?: number; sway?: boolean; delay?: number }) {
  const m: Record<CropState, { n: string; c: string }> = {
    none: { n: "seed-outline", c: F.dirtDark },
    draft: { n: "sprout", c: F.greenDark },
    submitted: { n: "flower-tulip", c: "#E8745A" },
    leader_ok: { n: "flower-tulip", c: "#D9A020" },
    graded: { n: "fruit-cherries", c: "#D6342A" },
    returned: { n: "sprout", c: "#B08A2A" },
  };
  const x = m[state] ?? m.none;
  const icon = <Mci name={x.n} size={size} color={x.c} />;
  return state === "graded" || state === "submitted" || state === "leader_ok" ? <Sway delay={delay} deg={4}>{icon}</Sway> : icon;
}

export type FieldLesson = { id: string; title: string; states: CropState[]; hint?: string };
/** 農田：每一堂是一塊田，田裡的作物＝這堂每個作業項目的狀態。點田就切換到那一堂。 */
export function FarmField({ lessons, value, onChange }: { lessons: FieldLesson[]; value: string; onChange: (id: string) => void }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {lessons.map((l, i) => {
        const on = l.id === value;
        const done = l.states.length > 0 && l.states.every((s) => s === "graded");
        return (
          <Pressable key={l.id} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${l.title}${l.hint ? `，${l.hint}` : ""}`} onPress={() => onChange(l.id)} style={{ flexBasis: "31%", flexGrow: 1 }}>
            <View style={{ backgroundColor: F.dirt, borderRadius: 10, borderWidth: 3, borderColor: on ? F.red : "#6A4420", borderStyle: on ? "dashed" : "solid", minHeight: 82, padding: 6, alignItems: "center", justifyContent: "space-between", transform: [{ translateY: on ? -2 : 0 }] }}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 0, minHeight: 30 }}>
                {l.states.length ? l.states.slice(0, 5).map((s, k) => <Crop key={k} state={s} size={24} delay={i * 120 + k * 80} />) : <Mci name="seed-outline" size={24} color={F.dirtDark} />}
              </View>
              <Text style={{ color: F.creamLight, fontWeight: "800", fontSize: 14 }}>{l.title}</Text>
              {done ? (
                <View style={{ position: "absolute", top: -8, right: -6, backgroundColor: F.grassDark, borderColor: F.greenDark, borderWidth: 2, borderRadius: 12, width: 24, height: 24, alignItems: "center", justifyContent: "center" }}>
                  <Mci name="check" size={16} color="#fff" />
                </View>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** 頁面上方的農場風景：太陽、飄動的雲、小屋、樹、起伏的草地（純裝飾，不影響操作）。 */
export function FarmBanner({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <View style={{ height: 128, borderRadius: 16, overflow: "hidden", backgroundColor: F.sky, borderWidth: 3, borderColor: F.woodDark }} accessible={false}>
      <View style={{ position: "absolute", top: 12, right: 22, width: 40, height: 40, borderRadius: 20, backgroundColor: "#FFF3A0" }} />
      <Drift style={{ position: "absolute", top: 10, left: 8 }} dist={50} ms={7000}><Mci name="cloud" size={54} color="#FFFFFF" /></Drift>
      <Drift style={{ position: "absolute", top: 40, left: 170 }} dist={36} ms={9000} delay={900}><Mci name="cloud" size={38} color="#F4FAFF" /></Drift>
      <View style={{ position: "absolute", left: -30, bottom: -50, width: 240, height: 110, borderRadius: 120, backgroundColor: "#8FD078" }} />
      <View style={{ position: "absolute", right: -40, bottom: -56, width: 260, height: 120, borderRadius: 130, backgroundColor: "#78C45A" }} />
      <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 26, backgroundColor: F.grassDark }} />
      <View style={{ position: "absolute", left: 22, bottom: 16 }}><Mci name="home-variant" size={52} color="#C8523C" /></View>
      <View style={{ position: "absolute", left: 82, bottom: 14 }}><Mci name="tree" size={42} color="#3F8A30" /></View>
      <Bob style={{ position: "absolute", right: 70, bottom: 16 }}><Mci name="tractor" size={40} color="#D9822B" /></Bob>
      <View style={{ position: "absolute", right: 22, bottom: 14 }}><Mci name="mailbox" size={36} color="#4A86C8" /></View>
      <View style={{ position: "absolute", top: 10, left: 12, right: 12, flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: F.text, fontWeight: "800", fontSize: 20, textShadowColor: "#FFFFFF", textShadowRadius: 3 }}>{title}</Text>
          {sub ? <Text style={{ color: F.text, fontSize: 13, textShadowColor: "#FFFFFF", textShadowRadius: 3 }}>{sub}</Text> : null}
        </View>
        {right}
      </View>
    </View>
  );
}
