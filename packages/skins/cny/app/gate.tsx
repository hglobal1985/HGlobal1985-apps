/**
 * 大門：整條亮著燈的年街——三隻小羊舉著金龍、舞獅和大鼓在最前面，兩邊掛大燈籠。按了登入就放鞭炮、滿天掉紅包（登入照常在走，不會等它）。
 * 字、登入按鈕的位置和經典校園一樣，只換後面的風景。
 */
import { useEffect } from "react";
import { useWindowDimensions, View } from "react-native";
import { rain } from "../../../kit/src/skin/burst";
import { GateView } from "../../../kit/src/skin/classic/gate.tsx";
import type { GateProps } from "../../../kit/src/skin/types.ts";
import { COIN_BIT, GOLD_BIT, PLUM, RED_BIT, RED_PACKET } from "../bits.ts";
import { lamp } from "../put.ts";
import { GATE_BACK, GATE_FEET, GATE_TROUPE, GATE_UP, GATE_WIDE, SKY, WIDE } from "../scene.ts";
import { Petals } from "./layer.tsx";
import { act, FILL, paper, piece } from "./marks.ts";
import { Troupe } from "./troupe.tsx";

const BACK = paper(GATE_BACK);
const LAMPS = [0, 1].map((i) => piece(...lamp(0, 0, 1, i)).at);
const GIFTS = [{ svg: RED_PACKET, size: 26 }, { svg: RED_BIT, size: 11 }, { svg: COIN_BIT, size: 17 }, { svg: PLUM, size: 20 }, { svg: GOLD_BIT, size: 12 }];
function Gifts() {
  useEffect(() => rain({ bits: GIFTS, n: 46, ms: 2600 }), []);
  return null;
}
/** 大燈籠：left／right＝掛在哪一邊，w＝多大，cord＝繩子多長。 */
function Lamp({ i, w, cord }: { i: 0 | 1; w: number; cord: number }) {
  return (
    <View {...act("csway")} style={[{ position: "absolute", top: 0, [i ? "right" : "left"]: 14, width: w, alignItems: "center" }, { animationDelay: `${-i * 1.7}s` } as object]}>
      <View style={{ width: 1.5, height: cord, backgroundColor: "#E8B54A" }} />
      <View style={[{ width: w, height: w * 1.5 }, LAMPS[i]!]} />
    </View>
  );
}
export default function Gate(p: GateProps) {
  const { width, height } = useWindowDimensions();
  // 下面白色面板大約 250 高；橫的時候面板在右邊（396 寬），街畫到底、往左挪，才在字的下面。
  const flat = height < 520 && width > height;
  const side = flat ? 396 : 0;
  const wide = width >= 600;
  // 平板、電腦：面板從下面算起最高 384，小羊、獅子、鼓都站在它上緣，上面留 130 給字。
  const big = Math.min(1.44, Math.max(0.7, (height - 514) / 240));
  const low = flat ? 0 : wide ? 384 - (430 - GATE_FEET) * big : Math.min(262, height * 0.4);
  const h = wide && !flat ? 430 * big : Math.min(wide ? 620 : 430, height - low - (flat ? 88 : 150));
  const k = h / 430;
  /** 街要蓋滿整個寬度：很寬的螢幕跟著放大，從下面對齊。 */
  const full = Math.max(WIDE * k, width + side);
  return (
    <GateView
      {...p}
      night
      back={
        <View aria-hidden style={[FILL, { overflow: "hidden", pointerEvents: "none" }, { backgroundImage: SKY } as object]}>
          <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: low + 1, backgroundColor: "#3A0B14" }} />
          <View style={{ position: "absolute", left: flat ? -side / 2 : 0, width: "100%", bottom: low, height: h }}>
            <View style={[{ position: "absolute", left: "50%", bottom: 0, width: full, marginLeft: -full / 2, height: (full / WIDE) * (430 + GATE_UP) }, BACK]} />
            <Troupe plan={wide && !flat ? GATE_WIDE : GATE_TROUPE} k={k} />
          </View>
          <Lamp i={0} w={wide ? 74 : 46} cord={wide ? 54 : 18} />
          {flat ? null : <Lamp i={1} w={wide ? 74 : 46} cord={wide ? 30 : 34} />}
          <View style={[FILL, { opacity: 0.6 }]}>
            <Petals n={wide ? 20 : 12} />
          </View>
          {p.going ? <Gifts /> : null}
        </View>
      }
    />
  );
}
