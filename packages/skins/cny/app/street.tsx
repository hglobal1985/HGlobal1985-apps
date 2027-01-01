/**
 * 首頁最上面的年街：三隻小羊舉著金龍、舞獅、大鼓、燈籠、鞭炮。可以玩——
 * 點龍就舞得更高；點小羊咩一聲跳起來；點獅子搖頭吐紅包；點鼓咚咚咚；點鞭炮劈哩啪啦、滿地紅紙；點燈籠晃一晃。
 */
import { type ReactNode, useRef } from "react";
import { type HostInstance, View } from "react-native";
import { ring } from "../../../kit/src/feel/feel.ts";
import { type Bit, burst, rain } from "../../../kit/src/skin/burst";
import { useSkin } from "../../../kit/src/skin/skin.tsx";
import type { SoundNote } from "../../../kit/src/skin/types.ts";
import { useTheme } from "../../../kit/src/theme/theme.tsx";
import { through } from "../../../kit/src/theme/through.ts";
import { Press } from "../../../kit/src/ui/press";
import { Text } from "../../../kit/src/ui/text.tsx";
import { COIN_BIT, GOLD_BIT, PLUM, RED_BIT, RED_PACKET } from "../bits.ts";
import { COVER_BACK, COVER_TROUPE, SKY, WIDE } from "../scene.ts";
import { FILL, paper } from "./marks.ts";
import { BAA, CHIMES, CRACKERS, DRAGON_DANCE, DRUMS, LION_DANCE } from "./sounds.ts";
import { type Parts, Troupe } from "./troupe.tsx";

const BACK = paper(COVER_BACK);
const LUCK: Bit[] = [{ svg: RED_PACKET, size: 22 }, { svg: COIN_BIT, size: 15 }, { svg: GOLD_BIT, size: 11 }];
const SCRAPS: Bit[] = [{ svg: RED_BIT, size: 10 }, { svg: RED_BIT, size: 7 }, { svg: GOLD_BIT, size: 9 }];
type Who = keyof Parts;
const swing = (to: string, back = "none"): Keyframe[] => [{ transform: "none" }, { transform: to, offset: 0.2 }, { transform: back, offset: 0.4 }, { transform: to, offset: 0.6 }, { transform: back, offset: 0.8 }, { transform: "none" }];
const MOVES: Record<Who, readonly [Keyframe[], number, string]> = {
  lamps: [swing("translateX(-3px) rotate(-.8deg)", "translateX(3px) rotate(.8deg)"), 900, "50% 0"],
  strings: [swing("translate(2px,-1px)", "translate(-2px,1px)"), 700, "50% 50%"],
  drum: [swing("scale(1.05,.93)"), 620, "61px 184px"],
  lambs: [swing("translateY(-9px)"), 760, "50% 50%"],
  dragon: [swing("translateY(-15px) rotate(-3deg)", "translateY(7px) rotate(2.500deg)"), 1300, "195px 76px"],
  lion: [swing("translateY(-8px) rotate(-7deg)", "rotate(6deg)"), 1000, "314px 180px"],
};
export function Street() {
  const { c, sp } = useTheme();
  const { say } = useSkin();
  const box = useRef<HostInstance | null>(null);
  const el = useRef<Partial<Record<Who, HostInstance | null>>>({});
  const keep = (k: Who) => (x: HostInstance | null) => void (el.current[k] = x);
  const go = (k: Who, notes: readonly SoundNote[]) => {
    ring(notes);
    const [frames, duration, transformOrigin] = MOVES[k];
    (el.current[k] as unknown as Element | null | undefined)?.animate?.(frames.map((f) => ({ ...f, transformOrigin })), { duration, easing: "ease-in-out" });
  };
  /** 場景裡的一個點，在整個畫面的哪裡。 */
  const at = (x: number, y: number) => {
    const r = (box.current as unknown as Element | null)?.getBoundingClientRect?.();
    return r ? { x: r.left + r.width / 2 + x - 195, y: r.bottom - 197 + y } : undefined;
  };
  const bang = () => {
    go("strings", CRACKERS);
    for (const x of [331, 349]) burst({ at: at(x, 34), bits: SCRAPS, n: 16, reach: 70, fall: 110, ms: 1200 });
  };
  const lion = () => {
    go("lion", LION_DANCE);
    burst({ at: at(300, 160), bits: LUCK, n: 14, reach: 120, fall: 90, ms: 1500 });
  };
  const dance = () => {
    go("dragon", DRAGON_DANCE);
    rain({ bits: [...LUCK, { svg: PLUM, size: 16 }], n: 20, ms: 2400 });
  };
  const zone = (label: string, x: number, y: number, w: number, h: number, press: () => void): ReactNode => (
    <View key={label + x} style={{ position: "absolute", left: x - 195, top: y, width: w, height: h }}>
      <Press label={label} sound={false} squeeze="none" onPress={press} style={{ flex: 1 }} />
    </View>
  );
  return (
    <View ref={box} style={[{ height: 196, borderRadius: 20, overflow: "hidden", borderWidth: 1, borderColor: c.border }, { backgroundImage: SKY } as object]}>
      {/* 外框佔掉上下各 1 點：和伺服器先畫的一樣從最下面對齊，換手時才不會跳。 */}
      <View style={[{ position: "absolute", left: 0, right: 0, bottom: 0, height: 196 }, through]}>
        <View aria-hidden style={[FILL, { left: "50%", width: WIDE, marginLeft: -WIDE / 2, pointerEvents: "none" }, BACK]} />
        <Troupe plan={COVER_TROUPE} parts={{ lamps: keep("lamps"), strings: keep("strings"), drum: keep("drum"), lambs: keep("lambs"), dragon: keep("dragon"), lion: keep("lion") }} />
        <View style={[{ position: "absolute", top: 0, left: "50%", width: 0, height: 196 }, through]}>
          {zone("燈籠", 104, 0, 206, 50, () => go("lamps", CHIMES))}
          {zone("舞龍", 52, 50, 290, 52, dance)}
          {zone("三隻小羊", 84, 104, 176, 84, () => go("lambs", BAA))}
          {zone("舞獅", 264, 96, 110, 94, lion)}
          {zone("大鼓", 34, 136, 48, 56, () => go("drum", DRUMS))}
          {zone("鞭炮", 318, 0, 46, 50, bang)}
        </View>
      </View>
      <View style={{ position: "absolute", top: 6, left: sp(8), paddingVertical: 1, paddingHorizontal: sp(10), borderRadius: 14, backgroundColor: "#2A071EB3", pointerEvents: "none" }}>
        <Text bold style={{ color: "#FFE7B5" }}>
          {say.gateTitle}
        </Text>
      </View>
    </View>
  );
}
