/**
 * 首頁最上面的台北跨年夜：對岸的 101 和摩天輪，山坡上一群人在看煙火。可以玩——
 * 點天空那裡就放一朵；點 101 從塔頂一路放到最大；點摩天輪噴一圈彩色光點；點人群大家一起跳、一起歡呼。
 */
import { useRef } from "react";
import { type HostInstance, View } from "react-native";
import { ring } from "../../../kit/src/feel/feel.ts";
import { type Bit, burst, rain } from "../../../kit/src/skin/burst";
import { Pic } from "../../../kit/src/skin/pic";
import { useSkin } from "../../../kit/src/skin/skin.tsx";
import { useTheme } from "../../../kit/src/theme/theme.tsx";
import { through } from "../../../kit/src/theme/through.ts";
import { Press } from "../../../kit/src/ui/press";
import { Text } from "../../../kit/src/ui/text.tsx";
import { CITY, NIGHT, RIBBON, SPARK, STARS } from "../pics.ts";
import { COVER_SHOTS, Fireworks } from "./fireworks.tsx";
import { FILL } from "./marks.ts";
import { shoot } from "./shoot";
import { CHEERS, FANFARE, SHELL, WHEEL } from "./sounds.ts";

const LIGHTS: Bit[] = ["#FF6F91", "#FFD66B", "#6FE3FF", "#C59BFF"].map((color) => ({ svg: SPARK, size: 16, color }));
const PARTY: Bit[] = [...LIGHTS, ...["#FFD66B", "#FF8AB0", "#8FE8FF"].map((color) => ({ svg: RIBBON, size: 18, color }))];
const spot = (el: HostInstance | null) => {
  const r = (el as unknown as Element | null)?.getBoundingClientRect?.();
  return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height, w: r.width } : undefined;
};
const jump = (el: HostInstance | null) => (el as unknown as Element | null)?.animate?.([{ transform: "none" }, { transform: "translateY(-5px)", offset: 0.25 }, { transform: "none", offset: 0.5 }, { transform: "translateY(-5px)", offset: 0.75 }, { transform: "none" }], { duration: 620, easing: "ease-in-out" });

export function Night() {
  const { c, sp } = useTheme();
  const { say } = useSkin();
  const scene = useRef<HostInstance | null>(null);
  const tower = useRef<HostInstance | null>(null);
  const at = useRef<{ x: number; y: number } | null>(null);
  /** 手指點哪裡就放在哪裡；用鍵盤按的放在正中間。 */
  const tap = () => {
    ring(SHELL);
    const mid = spot(scene.current);
    const to = at.current ?? (mid && { x: mid.x, y: mid.y - 50 });
    at.current = null;
    if (to) shoot([{ ...to, size: 120 }]);
  };
  /** 從塔頂往兩邊，一朵接一朵。 */
  const show = () => {
    ring(FANFARE);
    const at = spot(tower.current);
    if (!at) return;
    const top = at.y - at.h / 2;
    shoot([[0, 6, 170], [-70, 26, 120], [70, 20, 120], [-128, 4, 96], [130, 10, 100], [0, 46, 110]].map(([dx, dy, size], i) => ({ x: at.x + dx!, y: top + dy!, size: size!, late: i * 150 })));
  };
  const turn = () => {
    ring(WHEEL);
    const at = spot(scene.current);
    if (at) burst({ at: { x: at.x - Math.min(145, at.w / 2 - 20), y: at.y + 12 }, bits: LIGHTS, n: 14, reach: 80, fall: 40, ms: 1100 });
  };
  const cheer = () => {
    ring(CHEERS);
    jump(scene.current);
    rain({ bits: PARTY, n: 24, ms: 2200 });
  };
  return (
    <View style={[{ height: 196, borderRadius: 20, overflow: "hidden", borderWidth: 1, borderColor: c.border }, { backgroundImage: NIGHT } as object]}>
      <Pic svg={STARS} w="100%" h={90} style={{ position: "absolute", left: 0, top: 0 }} />
      <Fireworks list={COVER_SHOTS} />
      <View ref={scene} style={[FILL, { pointerEvents: "none" }]}>
        <Pic svg={CITY} w="100%" h="100%" />
      </View>
      <View onPointerDown={(e) => void (at.current = { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY })} style={FILL}>
        <Press label="放一朵煙火" sound={false} squeeze="none" onPress={tap} style={{ flex: 1 }} />
      </View>
      <View style={[{ position: "absolute", top: 8, bottom: 48, left: "50%", width: 0 }, through]}>
        <View ref={tower} style={{ position: "absolute", top: 0, bottom: 0, left: -24, width: 48 }}>
          <Press label="台北 101 放煙火" sound={false} squeeze="none" onPress={show} style={{ flex: 1 }} />
        </View>
        <View style={{ position: "absolute", bottom: 0, height: 56, left: -172, width: 56 }}>
          <Press label="摩天輪" sound={false} squeeze="none" onPress={turn} style={{ flex: 1 }} />
        </View>
      </View>
      <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 46 }}>
        <Press label="一起歡呼" sound={false} squeeze="none" onPress={cheer} style={{ flex: 1 }} />
      </View>
      <View style={{ position: "absolute", top: 8, left: sp(14), pointerEvents: "none" }}>
        <Text bold style={{ color: "#FFE7B5" }}>
          {say.gateTitle}
        </Text>
      </View>
    </View>
  );
}
