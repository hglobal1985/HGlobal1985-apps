/** 每一款 App 接在會員中心上的圖：線是綠的＝正常、紅的＝沒有回答。一款壞了，其他照常。 */
import { View } from "react-native";
import { shadow, useTheme, type Tint } from "@kit/theme";
import { AppMark, Icon, Text, type IconName } from "@kit/ui";
import { Circle, Path, Svg } from "@kit/ui/svg";
import type { AppState } from "@shared/ops.ts";
import { Lamp } from "../parts/lamp.tsx";

const W = 390;
const H = 236;
const MID = { x: 195, y: 176 };
const NODES: { app: string; x: number; y: number; icon?: IconName; tint?: Tint }[] = [
  { app: "learn", x: 58, y: 84 },
  { app: "homework", x: 195, y: 40, icon: "ph-clipboard-text-fill", tint: "orange" },
  { app: "join", x: 332, y: 84, icon: "ph-fork-knife-fill", tint: "red" },
];
export function Hub({ apps }: { apps: AppState[] }) {
  const { c, tint } = useTheme();
  const of = (app: string) => apps.find((a) => a.app === app);
  const id = of("id");
  const say = apps.map((a) => `${a.name}${a.state === "ok" ? "正常" : a.text}`).join("、");
  return (
    <View role="img" aria-label={say} style={{ width: "100%", maxWidth: W, height: H, alignSelf: "center" }}>
      <Svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} style={{ position: "absolute" } as object}>
        {NODES.map((n) => {
          const s = of(n.app)?.state ?? "unknown";
          const ink = s === "bad" ? c.danger : s === "unknown" ? c.border : s === "warn" ? c.warning : c.success;
          const bend = n.x === MID.x ? `M${MID.x} ${MID.y}V${n.y}` : `M${MID.x} ${MID.y}Q${(n.x + MID.x) / 2 + (n.x < MID.x ? 22 : -22)} ${n.y + 26} ${n.x} ${n.y}`;
          return <Path key={n.app} d={bend} fill="none" stroke={ink} strokeWidth={4} strokeLinecap="round" strokeDasharray={s === "ok" || s === "warn" ? undefined : "2 9"} />;
        })}
        <Circle cx={MID.x} cy={MID.y - 62} r={6} fill={c.gold} />
      </Svg>
      {NODES.map((n) => (
        <Node key={n.app} x={n.x} y={n.y} name={of(n.app)?.name ?? ""} state={of(n.app)?.state ?? "unknown"}>
          {n.icon ? (
            <View style={{ width: 58, height: 58, borderRadius: 18, backgroundColor: tint(n.tint!), alignItems: "center", justifyContent: "center" }}>
              <Icon name={n.icon} size={30} fixed color={c.surface} />
            </View>
          ) : (
            <AppMark size={58} />
          )}
        </Node>
      ))}
      <View style={{ position: "absolute", left: `${(MID.x / W) * 100}%`, top: MID.y - 46, marginLeft: -46, width: 92, height: 92, borderRadius: 28, backgroundColor: c.gold, alignItems: "center", justifyContent: "center", gap: 2, boxShadow: shadow.card }}>
        <Icon name="ph-identification-card-fill" size={34} fixed color={c.goldText} />
        <Text variant="tiny" bold style={{ color: c.goldText }}>
          會員中心
        </Text>
        <View style={{ position: "absolute", top: -7, right: -7, backgroundColor: c.background, borderRadius: 999 }}>
          <Lamp state={id?.state ?? "unknown"} size={22} />
        </View>
      </View>
    </View>
  );
}
function Node({ x, y, name, state, children }: { x: number; y: number; name: string; state: AppState["state"]; children: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={{ position: "absolute", left: `${(x / W) * 100}%`, top: y - 34, marginLeft: -44, width: 88, alignItems: "center", gap: 4 }}>
      <View style={{ boxShadow: shadow.card, borderRadius: 18 }}>
        {children}
        <View style={{ position: "absolute", top: -7, right: -7, backgroundColor: c.background, borderRadius: 999 }}>
          <Lamp state={state} size={22} />
        </View>
      </View>
      <Text variant="tiny" bold style={{ backgroundColor: c.background, paddingHorizontal: 4 }}>
        {name}
      </Text>
    </View>
  );
}
