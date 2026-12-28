/**
 * 耶誕小鎮（首頁最上面第一列；伺服器先畫的那一張在 ../stage.ts 的 .ch，改了高度兩邊一起改）：下雪、小火車載禮物開過去、聖誕老人飛過天空、雪人揮手。
 * 每一樣都可以按：雪人跳起來丟雪球、火車鳴汽笛、雪橇掉禮物、按天空就下一場雪。不影響任何功能。
 */
import { useRef } from "react";
import { View, type HostInstance } from "react-native";
import { ring } from "../../../kit/src/feel/feel.ts";
import { useTheme } from "../../../kit/src/theme/theme.tsx";
import { through } from "../../../kit/src/theme/through.ts";
import { Press } from "../../../kit/src/ui/press";
import { Text } from "../../../kit/src/ui/text.tsx";
import { burst, rain, type Bit } from "../../../kit/src/skin/burst";
import { STAR } from "../../../kit/src/skin/bits.ts";
import { Pic } from "../../../kit/src/skin/pic";
import { useSkin } from "../../../kit/src/skin/skin.tsx";
import { Flakes } from "./flakes.tsx";
import { act, FILL, LIGHTS_H, lightStrip } from "./marks.ts";
import { CANDY, FLAKE, GIFT, SLEIGH, SNOWMAN, TOWN, TRAIN } from "../pics.ts";
import { SLEIGH_BELLS, SNOWBALL, WHISTLE } from "./sounds.ts";

const FLAKES: Bit[] = [{ svg: FLAKE, size: 20, color: "#8FBBDB" }, { svg: FLAKE, size: 14, color: "#B9D7EA" }];
const GIFTS: Bit[] = [{ svg: GIFT, size: 26 }, { svg: STAR, size: 20 }, { svg: CANDY, size: 22 }];
/** 按到的那個東西現在在畫面上的哪裡（它自己在動）。 */
const spot = (el: HostInstance | null) => {
  const r = (el as unknown as Element | null)?.getBoundingClientRect?.();
  return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : undefined;
};
const jump = (el: HostInstance | null) => (el as unknown as Element | null)?.animate?.([{ transform: "none" }, { transform: "translateY(-26px) rotate(-7deg) scale(1.04,.97)", offset: 0.35 }, { transform: "translateY(0) scale(1.1,.9)", offset: 0.7 }, { transform: "none" }], { duration: 620, easing: "cubic-bezier(.3,.7,.4,1)" });

export function Town() {
  const { c, dark, sp } = useTheme();
  const { say } = useSkin();
  const man = useRef<HostInstance | null>(null);
  const train = useRef<HostInstance | null>(null);
  const sleigh = useRef<HostInstance | null>(null);
  const play = (what: () => void, notes: Parameters<typeof ring>[0]) => () => {
    ring(notes);
    what();
  };
  return (
    <View style={[{ height: 196, borderRadius: 20, overflow: "hidden", borderWidth: 1, borderColor: c.border }, { backgroundImage: dark ? "linear-gradient(#10273F, #1B4059)" : "linear-gradient(#D9EAF7, #F6FAFD)" } as object]}>
      <Press label="下一場雪" sound={false} squeeze="none" onPress={play(() => rain({ bits: FLAKES, n: 26, ms: 2400 }), SNOWBALL)} style={FILL} />
      <Pic svg={TOWN(dark)} w="100%" h={160} style={{ position: "absolute", left: 0, bottom: 0 }} />
      <Flakes n={14} near color={dark ? "#DCEAF5" : "#9DC3DF"} />
      <View {...act("sleigh")} style={[{ position: "absolute", top: 36, left: 0, width: "100%" }, through]}>
        <View ref={sleigh} style={{ width: 140 }}>
          <Press label="聖誕老人" sound={false} onPress={play(() => burst({ at: spot(sleigh.current), bits: GIFTS, n: 14, reach: 90, fall: 240, ms: 1500 }), SLEIGH_BELLS)}>
            <Pic svg={SLEIGH} w={140} h={41} />
          </Press>
        </View>
      </View>
      <View {...act("train")} style={[{ position: "absolute", bottom: 8, left: 0, width: "100%" }, through]}>
        <View ref={train} style={{ width: 178 }}>
          <Press label="小火車" sound={false} onPress={play(() => burst({ at: spot(train.current), bits: GIFTS, n: 9, reach: 80, fall: 60, ms: 1200 }), WHISTLE)}>
            <Pic svg={TRAIN} w={178} h={44} />
          </Press>
        </View>
      </View>
      <View style={{ position: "absolute", right: 14, bottom: 14 }}>
        <Press label="雪人" sound={false} onPress={play(() => (jump(man.current), burst({ at: spot(man.current), bits: FLAKES, n: 14, reach: 90, fall: 70 })), SNOWBALL)}>
          <View ref={man}>
            <Pic svg={SNOWMAN} w={66} h={82} />
          </View>
        </Press>
      </View>
      <View {...act("blink")} style={[{ position: "absolute", top: 0, left: 0, right: 0, height: LIGHTS_H, pointerEvents: "none" }, lightStrip()]} />
      <View style={{ position: "absolute", top: LIGHTS_H + 4, left: sp(14), pointerEvents: "none" }}>
        <Text bold style={{ color: dark ? "#F5C842" : "#A31D28" }}>
          {say.gateTitle}
        </Text>
      </View>
    </View>
  );
}
