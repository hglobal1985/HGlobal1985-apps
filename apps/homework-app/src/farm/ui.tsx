import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useEffect, useRef, type ReactNode } from "react";
import { Animated, Easing, Pressable, Text, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { Bob, Drift, Sway, useReduceMotion } from "./anim";
import { BannerFx, CropFx, Hop, Squish, StarsRow, Twinkle, useCountUp } from "./fx";
import type { ArtName } from "./art";
import { F } from "./palette";
import { PixelBox, type BoxTone } from "./pixel-box";
import { useData } from "@/state/session";
import type { Wallet } from "@homework/contract";
import { Sprite, Tiled } from "./sprite";
import { Banner } from "./vec";
import { useTheme } from "@/theme/theme";
import { useFarmTheme, useSkin } from "./themes";

type IconName = keyof typeof MaterialCommunityIcons.glyphMap;
export const Mci = ({ name, size = 24, color = F.text }: { name: string; size?: number; color?: string }) => <MaterialCommunityIcons name={name as IconName} size={size} color={color} />;

/** 遊戲字：深棕字、帶一格硬陰影（像素遊戲常見的字）。light＝淺色字＋深色陰影，放在深色底上用。 */
export function GameText({ children, size = 16, light, style, numberOfLines }: { children: ReactNode; size?: number; light?: boolean; style?: StyleProp<TextStyle>; numberOfLines?: number }) {
  const garden = useSkin().paper;
  const { c } = useTheme();
  return (
    <Text
      numberOfLines={numberOfLines}
      style={[
        { color: light ? "#fff6d8" : garden ? c.text : F.text, fontSize: size, fontWeight: "800", letterSpacing: 0.5 },
        // 像素風：一格硬陰影；花園手帳：不加陰影，淺色字用柔和的深色暈邊
        garden ? (light ? { textShadowColor: "rgba(90,61,34,0.7)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 } : null) : { textShadowColor: light ? "#3d2412" : "rgba(255,240,200,0.9)", textShadowOffset: { width: 1, height: 1 }, textShadowRadius: 0 },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

/** 像素木框面板（農場主題）。onPress＝整張可點，按下會往下沉一格。 */
export function FarmPanel({ children, tone = "cream", style, innerStyle, onPress, gap = 8 }: { children: ReactNode; tone?: "cream" | "wood" | "dirt" | BoxTone; style?: StyleProp<ViewStyle>; innerStyle?: StyleProp<ViewStyle>; onPress?: () => void; gap?: number }) {
  const box = <PixelBox tone={tone} gap={gap} innerStyle={innerStyle}>{children}</PixelBox>;
  if (!onPress) return <View style={style}>{box}</View>;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [style, pressed && { transform: [{ translateY: 3 }] }]}>
      {box}
    </Pressable>
  );
}

/** 金幣（＝分數）：像素金幣，spin＝慢慢轉。 */
export function Coin({ size = 24, spin }: { size?: number; spin?: boolean }) {
  const v = useRef(new Animated.Value(0)).current;
  const reduce = useReduceMotion();
  useEffect(() => {
    if (!spin || reduce) return;
    const a = Animated.loop(Animated.sequence([Animated.timing(v, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.sin), useNativeDriver: true }), Animated.timing(v, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.sin), useNativeDriver: true })]));
    a.start();
    return () => a.stop();
  }, [spin, reduce, v]);
  const scaleX = v.interpolate({ inputRange: [0, 1], outputRange: [1, 0.25] });
  return (
    <Animated.View style={{ transform: [{ scaleX: spin ? scaleX : 1 }] }}>
      <Sprite name="coin" px={Math.max(1, Math.round(size / 12))} />
    </Animated.View>
  );
}

export function CoinBadge({ value, label }: { value: number | string; label?: string }) {
  const hand = useSkin().hand;
  const num = useCountUp(typeof value === "number" ? value : 0, hand && typeof value === "number"); // 蠟筆風格：分數從 0 滾上去
  return (
    <PixelBox tone="wood" bw={2} pad={5} gap={0} innerStyle={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 4 }}>
      <View>
        <Coin size={24} spin />
        {hand ? <Twinkle size={10} style={{ right: -4, top: -4 }} /> : null}
      </View>
      <GameText size={20}>{hand && typeof value === "number" ? num : value}</GameText>
      {label ? <Text style={{ color: F.muted, fontSize: 12, fontWeight: "700" }}>{label}</Text> : null}
    </PixelBox>
  );
}

/** 作物：種子 → 發芽 → 開花（已送出）→ 結果（老師已通過）。 */
export type CropState = "none" | "draft" | "submitted" | "leader_ok" | "graded" | "returned";
const CROP_ART: Record<CropState, ArtName> = { none: "seed", draft: "sprout", submitted: "flower", leader_ok: "flowerGold", graded: "tomato", returned: "wilt" };
export function Crop({ state, size = 32, delay = 0 }: { state: CropState; size?: number; delay?: number }) {
  const name = CROP_ART[state] ?? "seed";
  const px = Math.max(1, Math.round(size / 16));
  const s = <Sprite name={name} px={px} />;
  if (useSkin().hand) return <CropFx state={state} delay={delay}>{s}</CropFx>; // 蠟筆風格：作物各自「活著」
  return state === "graded" || state === "submitted" || state === "leader_ok" ? <Sway delay={delay} deg={3}>{s}</Sway> : s;
}

/** 田地底：像素風＝翻好的田磚；花園手帳＝圓角的深色土壤紙卡。 */
export function SoilBed({ children, style, selected }: { children?: ReactNode; style?: StyleProp<ViewStyle>; selected?: boolean }) {
  const sk = useSkin();
  if (sk.paper) {
    return <View style={[{ backgroundColor: "#8a5a34", borderRadius: 10, borderWidth: 2, borderColor: selected ? sk.accent : "#5a3a1c", borderStyle: selected ? "dashed" : "solid", overflow: "hidden" }, style]}>{children}</View>;
  }
  return <Tiled name="soil" px={3} style={style}>{children}</Tiled>;
}

export type FieldLesson = { id: string; title: string; states: CropState[]; hint?: string };
/** 農田：每一堂是一塊翻好的田，田裡的作物＝這堂每個作業項目的狀態。點田就切換到那一堂。 */
export function FarmField({ lessons, value, onChange }: { lessons: FieldLesson[]; value: string; onChange: (id: string) => void }) {
  const sk = useSkin();
  // 蠟筆塗鴉：每張課程卡固定一樣高（容納 6 個作業、兩排），不管這堂有幾個作業；有三顆星評價與動畫
  if (sk.hand) return <CrayonField lessons={lessons} value={value} onChange={onChange} />;
  // 花園手帳：花壇總覽——每一堂是一座木框花壇，盆栽排成一列；已開花的數量寫在花壇上
  if (sk.paper)
    return (
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {lessons.map((l, i) => {
          const on = l.id === value;
          const bloom = l.states.filter((s) => s === "graded" || s === "submitted" || s === "leader_ok").length;
          const done = l.states.length > 0 && l.states.every((s) => s === "graded");
          return (
            <Pressable key={l.id} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${l.title}${l.hint ? `，${l.hint}` : ""}`} onPress={() => onChange(l.id)} style={{ flexBasis: "30%", flexGrow: 1, minWidth: 96 }}>
              <View style={{ backgroundColor: on ? sk.wood : sk.cream, borderRadius: 10, borderWidth: 2, borderColor: on ? sk.accent : sk.edge, paddingTop: 6, overflow: "hidden", transform: [{ translateY: on ? -2 : 0 }] }}>
                <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", alignItems: "flex-end", minHeight: 52, paddingHorizontal: 4 }}>
                  {l.states.length ? l.states.slice(0, 4).map((s, k) => <Crop key={k} state={s} size={32} delay={i * 120 + k * 80} />) : <Crop state="none" size={32} />}
                </View>
                {/* 木框花壇：花盆底下的木板 */}
                <View style={{ height: 10, backgroundColor: sk.soil, borderTopWidth: 2, borderTopColor: sk.soilEdge }} />
                <View style={{ paddingVertical: 4, alignItems: "center" }}>
                  <GameText size={14} numberOfLines={1}>{l.title}</GameText>
                  <Text style={{ fontSize: 11, color: sk.muted, fontWeight: "700" }}>{bloom}／{l.states.length || 0} 開花</Text>
                </View>
              </View>
              {done ? (
                <View style={{ position: "absolute", top: -6, right: -4, backgroundColor: "#e1f0cc", borderRadius: 12, borderWidth: 2, borderColor: "#3f7a2a", padding: 2 }}>
                  <Sprite name="tick" px={2} />
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    );
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
      {lessons.map((l, i) => {
        const on = l.id === value;
        const done = l.states.length > 0 && l.states.every((s) => s === "graded");
        return (
          <Pressable key={l.id} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${l.title}${l.hint ? `，${l.hint}` : ""}`} onPress={() => onChange(l.id)} style={{ flexBasis: "30%", flexGrow: 1, minWidth: 96 }}>
            <PixelBox tone={on ? "gold" : "wood"} bw={2} pad={4} gap={4} style={{ transform: [{ translateY: on ? -2 : 0 }] }}>
              <SoilBed selected={on} style={{ minHeight: 66, alignItems: "center", justifyContent: "flex-end", paddingBottom: 4, paddingTop: 4 }}>
                <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", maxWidth: 150 }}>
                  {l.states.length ? l.states.slice(0, 4).map((s, k) => <Crop key={k} state={s} size={32} delay={i * 120 + k * 80} />) : <Crop state="none" size={32} />}
                </View>
              </SoilBed>
              <GameText size={14} numberOfLines={1} style={{ textAlign: "center" }}>{l.title}</GameText>
            </PixelBox>
            {done ? (
              <View style={{ position: "absolute", top: -8, right: -4 }}>
                <PixelBox tone="green" bw={2} pad={2} gap={0}>
                  <Sprite name="tick" px={2} />
                </PixelBox>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** 頁面上方的農場風景：像素的天空、太陽、飄動的雲、農舍、樹、柵欄、小雞（純裝飾，不影響操作）。 */
const PET_ART: Record<string, ArtName> = { pet_cat: "cat", pet_bunny: "bunny", pet_dog: "dog" };
export function FarmBanner({ title, sub, right, scene = "home" }: { title: string; sub?: string; right?: ReactNode; scene?: "home" | "mail" | "gate" }) {
  // 外觀商店買的小動物與風景裝飾（沒買就是小雞、沒有裝飾）
  const { data: w } = useData<Wallet>("/farm/wallet");
  const pet = PET_ART[w?.equipped.find((x) => x.startsWith("pet_")) ?? ""] ?? "chick";
  const rainbow = !!w?.equipped.includes("deco_rainbow");
  const flowers = !!w?.equipped.includes("deco_flowers");
  const sk = useSkin();
  const themeId = useFarmTheme();
  if (sk.paper) {
    return (
      <PixelBox tone="sky" pad={0} gap={0} innerStyle={{ gap: 0 }}>
        <View style={{ height: 152, overflow: "hidden", borderRadius: 6 }} accessible={false}>
          <Banner colors={sk.scene} theme={themeId} />
          {rainbow ? <Sprite name="rainbow" px={3} style={{ position: "absolute", left: 96, top: 36, opacity: 0.9 }} /> : null}
          {flowers ? [0, 1, 2].map((i) => <Sprite key={i} name="flowers" px={2} style={{ position: "absolute", left: 20 + i * 110, bottom: 2 }} />) : null}
          {sk.hand ? <BannerFx /> : null}
          {sk.hand ? <Hop height={14} pause={500} style={{ position: "absolute", right: 8, bottom: 22 }}><Sprite name={pet} px={2} /></Hop> : <Bob px={3} style={{ position: "absolute", right: 8, bottom: 22 }}><Sprite name={pet} px={2} /></Bob>}
          <View style={{ position: "absolute", top: 10, left: 14, right: 14, flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
            <View style={{ flex: 1, backgroundColor: "rgba(255,246,224,0.9)", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4, alignSelf: "flex-start", maxWidth: "70%" }}>
              <GameText size={20}>{title}</GameText>
              {sub ? <GameText size={12} style={{ color: F.muted }}>{sub}</GameText> : null}
            </View>
            {right}
          </View>
        </View>
      </PixelBox>
    );
  }
  return (
    <PixelBox tone="sky" bw={3} pad={0} gap={0} innerStyle={{ gap: 0 }}>
      <View style={{ height: 152, overflow: "hidden", backgroundColor: "#8fd0f0" }} accessible={false}>
        <View style={{ position: "absolute", left: 0, right: 0, top: 0, height: 60, backgroundColor: "#a6dcf5" }} />
        <Sprite name="sun" px={2} style={{ position: "absolute", top: 8, right: 14 }} />
        <Drift style={{ position: "absolute", top: 46, left: 150 }} dist={40} ms={8000}><Sprite name="cloud" px={2} /></Drift>
        <Drift style={{ position: "absolute", top: 70, left: 90 }} dist={30} ms={10000} delay={900}><Sprite name="cloud" px={1} /></Drift>
        <Tiled name="grass" px={3} style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 62 }} />
        <View style={{ position: "absolute", left: 0, right: 0, bottom: 58, height: 3, backgroundColor: "#4a9a2c" }} />
        {rainbow ? <Sprite name="rainbow" px={3} style={{ position: "absolute", left: 120, top: 56 }} /> : null}
        <Sprite name="tree" px={3} style={{ position: "absolute", right: 14, bottom: 22 }} />
        {scene === "mail" ? <Sprite name="mailbox" px={4} style={{ position: "absolute", left: 28, bottom: 14 }} /> : <Sprite name="house" px={3} style={{ position: "absolute", left: 10, bottom: 16 }} />}
        <Sprite name="fence" px={3} style={{ position: "absolute", left: 124, bottom: 8 }} />
        <Sprite name="fence" px={3} style={{ position: "absolute", left: 172, bottom: 8 }} />
        {flowers ? [0, 1, 2].map((i) => <Sprite key={i} name="flowers" px={3} style={{ position: "absolute", left: 110 + i * 48, bottom: 0 }} />) : null}
        <Bob px={3} style={{ position: "absolute", left: 226, bottom: 6 }}><Sprite name={pet} px={3} /></Bob>
        <Sprite name="mailbox" px={2} style={{ position: "absolute", left: 112, bottom: 16 }} />
        <View style={{ position: "absolute", top: 8, left: 12, right: 12, flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <GameText size={22} light>{title}</GameText>
            {sub ? <GameText size={13} light>{sub}</GameText> : null}
          </View>
          {right}
        </View>
      </View>
    </PixelBox>
  );
}

/** 豐收慶典：整份作業的每一項都結果了（老師都評完分）。獎盃輕輕浮動、星星閃爍。 */
export function FarmCelebration({ total }: { total: number }) {
  return (
    <PixelBox tone="gold" bw={4} pad={14} gap={6} innerStyle={{ alignItems: "center", gap: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 10 }}>
        <Bob px={4} ms={700}><Sprite name="star" px={3} /></Bob>
        <Bob px={5} ms={900}><Sprite name="trophy" px={5} /></Bob>
        <Bob px={4} ms={800}><Sprite name="star" px={3} /></Bob>
      </View>
      <GameText size={24}>豐收慶典！</GameText>
      <Text style={{ color: F.muted, fontWeight: "700", textAlign: "center" }}>每一塊田都收成了，你一共收了 {total} 枚金幣。</Text>
    </PixelBox>
  );
}

const CRAYON_CROP_AREA = 84; // 兩排作物的高度（6 個作業）；每張課程卡一律這個高度
function CrayonField({ lessons, value, onChange }: { lessons: FieldLesson[]; value: string; onChange: (id: string) => void }) {
  const sk = useSkin();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
      {lessons.map((l, i) => {
        const on = l.id === value;
        const total = l.states.length;
        const filled = l.states.filter((s) => s === "graded" || s === "submitted" || s === "leader_ok").length;
        const done = total > 0 && l.states.every((s) => s === "graded");
        const ratio = total ? filled / total : 0;
        const stars = ratio >= 1 ? 3 : ratio >= 0.6 ? 2 : ratio > 0 ? 1 : 0;
        const shown: CropState[] = l.states.length ? l.states.slice(0, 6) : ["none"];
        const card = (
          <View style={{ height: 146, backgroundColor: on ? sk.wood : sk.cream, borderRadius: 14, borderTopRightRadius: 8, borderBottomLeftRadius: 8, borderWidth: 3, borderColor: on ? sk.accent : sk.edge, overflow: "hidden" }}>
            <View style={{ height: CRAYON_CROP_AREA, flexDirection: "row", flexWrap: "wrap", justifyContent: "center", alignContent: "center", paddingHorizontal: 2 }}>
              {shown.map((s, k) => (
                <View key={k} style={{ width: 31, height: 40, alignItems: "center", justifyContent: "flex-end" }}>
                  <Crop state={s} size={32} delay={i * 120 + k * 90} />
                </View>
              ))}
            </View>
            <View style={{ height: 8, backgroundColor: sk.soil, borderTopWidth: 2.5, borderTopColor: sk.soilEdge }} />
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 1 }}>
              <GameText size={14} numberOfLines={1}>{l.title}</GameText>
              <StarsRow stars={stars} size={14} />
            </View>
          </View>
        );
        return (
          <Squish key={l.id} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${l.title}${l.hint ? `，${l.hint}` : ""}`} onPress={() => onChange(l.id)} style={{ flexBasis: "30%", flexGrow: 1, minWidth: 96 }}>
            {on ? <Hop height={5} pause={1400} delay={i * 90}>{card}</Hop> : card}
            {done ? (
              <View style={{ position: "absolute", top: -7, right: -5, backgroundColor: "#d2f4cc", borderRadius: 12, borderWidth: 2.5, borderColor: "#2a8a38", padding: 2 }}>
                <Sprite name="tick" px={2} />
                <Twinkle size={13} style={{ right: -6, top: -8 }} />
              </View>
            ) : null}
          </Squish>
        );
      })}
    </View>
  );
}
