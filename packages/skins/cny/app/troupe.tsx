/**
 * 年街上的熱鬧：三隻小羊一起舉著金龍、舞獅、大鼓、燈籠、鞭炮，一塊一塊各自會動。首頁最上面和大門共用，位置在 ../scene.ts。
 * 晃的從正的角度開始，接手時才不會跳一下。每一塊只用位移、旋轉；舊手機只有龍和獅子動。
 */
import { Fragment } from "react";
import { type HostInstance, View } from "react-native";
import { weak } from "../../../kit/src/theme/weak";
import { CRACKER, DRAGON, DRUM, LINK, LION, TAIL, TRUNK } from "../big.ts";
import { LAMB } from "../pieces.ts";
import { lamp, type Spot, WAVE, waveAt } from "../put.ts";
import { dragon, lambX, POLE, type Troupe as Plan } from "../scene.ts";
import { act, piece } from "./marks.ts";

const one = (p: Spot[0], flip = false) => piece([p, 0, 0, 1, flip]);
const PIC = new Map<unknown, ReturnType<typeof piece>>([DRAGON, LINK, TAIL, DRUM, CRACKER, LION, TRUNK].map((p) => [p, one(p)]));
const SHEEP = one(LAMB, true);
const LAMPS = [0, 1, 2, 3, 4].map((i) => piece(...lamp(0, 0, 1, i)));
/** 一塊圖：(x, y) 是它自己的原點。flip＝圖已經左右相反。 */
function Bit({ pic, x, y, s, flip, move, late, rest }: { pic: ReturnType<typeof piece>; x: number; y: number; s: number; flip?: boolean; move?: string; late?: number; rest?: object }) {
  const [l, t, w, h] = pic.box;
  return <View {...(move ? act(move) : {})} style={[{ position: "absolute", left: x + (flip ? -(l + w) : l) * s, top: y + t * s, width: w * s, height: h * s }, pic.at, late === undefined ? null : ({ animationDelay: `${-late}s` } as object), rest]} />;
}
export type Parts = Partial<Record<"lamps" | "strings" | "drum" | "lambs" | "dragon" | "lion", (el: HostInstance | null) => void>>;
/** k＝放大幾倍（大門會跟著畫面放大）。最外面那一格要自己給高度，這裡以中間為準往兩邊擺。 */
export function Troupe({ plan, k = 1, parts = {} }: { plan: Plan; k?: number; parts?: Parts }) {
  const still = weak();
  const all = { position: "absolute", left: 0, top: 0, width: 390, height: 1 } as const;
  /** 手機關掉動畫時停在這裡：和伺服器先畫的同一個位置，龍才是彎的。 */
  const rest = (i: number): object => ({ transform: `translateY(${waveAt(i) * plan.wave}px)` });
  const wave = (i: number) => ({ move: "cwave", late: i * WAVE.step, rest: rest(i) });
  return (
    <View aria-hidden style={[{ position: "absolute", left: "50%", top: 0, width: 0, height: 0, pointerEvents: "none" }, { "--a": `${plan.wave}px`, transform: `scale(${k}) translateX(-195px)`, transformOrigin: "0 0" } as object]}>
      <View ref={parts.lamps} style={all}>
        {plan.lamps.map(([x, y, s], i) => (
          <Bit key={x} pic={LAMPS[i % 5]!} x={x} y={y} s={s} move={still ? undefined : "csway"} late={1.05 + (i % 2) * 2.1} />
        ))}
      </View>
      <View ref={parts.strings} style={all}>
        {plan.strings.map(([x, y, s], i) => (
          <Bit key={x} pic={PIC.get(CRACKER)!} x={x} y={y} s={s} move={still ? undefined : "csway"} late={1.05 + (i % 2) * 2.1} />
        ))}
      </View>
      <View ref={parts.drum} style={all}>
        <Bit pic={PIC.get(DRUM)!} {...plan.drum} />
      </View>
      <View ref={parts.lambs} style={all}>
        {plan.lambs.map((i) => {
          const [x, w] = [lambX(plan, i), 4.5 * plan.lamb.s];
          return (
            <Fragment key={i}>
              <View {...act("cwave")} style={[{ position: "absolute", left: x - 12 * plan.lamb.s - w / 2, top: plan.dragon.y, width: w, height: plan.lamb.y - plan.dragon.y, borderRadius: w, backgroundColor: POLE }, { animationDelay: `${-i * WAVE.step}s` } as object, rest(i)]} />
              <Bit pic={SHEEP} flip x={x} y={plan.lamb.y} s={plan.lamb.s} {...wave(i)} />
            </Fragment>
          );
        })}
      </View>
      <View ref={parts.dragon} style={all}>
        {dragon(plan.dragon.x, plan.dragon.y, plan.dragon.s, plan.dragon.n).map(({ spot: [p, x, y, s], i }) => (
          <Bit key={`${p === DRAGON ? "頭" : p === TAIL ? "尾" : "身"}${i}`} pic={PIC.get(p)!} x={x} y={y} s={s} {...wave(i)} />
        ))}
      </View>
      <View ref={parts.lion} style={all}>
        <Bit pic={PIC.get(TRUNK)!} {...plan.lion} move={still ? undefined : "cstep"} />
        <Bit pic={PIC.get(LION)!} x={plan.lion.x - 4 * plan.lion.s} y={plan.lion.y - 12 * plan.lion.s} s={plan.lion.s} move="cnod" late={0.6} />
      </View>
    </View>
  );
}
