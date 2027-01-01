/** 大門：整張風景，上面飄著小東西。按了登入，鏡頭慢慢往前走進去、灑滿整個畫面（登入照常在走，不會等它）。字、登入按鈕的位置和經典校園一樣。 */
import { useEffect } from "react";
import { useWindowDimensions, View } from "react-native";
import { rain } from "../../../kit/src/skin/burst";
import { GateView } from "../../../kit/src/skin/classic/gate.tsx";
import type { GateProps } from "../../../kit/src/skin/types.ts";
import type { Scenic } from "../spec.ts";
import { Drift, FILL, photo } from "./parts.tsx";

export function ScenicGate({ x, ...p }: GateProps & { x: Scenic }) {
  const { width, height } = useWindowDimensions();
  const going = !!p.going;
  useEffect(() => {
    if (going) rain({ bits: x.bits.map((svg, i) => ({ svg, size: i % 2 ? 18 : 26 })), n: 40, ms: 2400 });
  }, [going, x]);
  // 下面白色面板大約 260 高；手機橫放時面板在右邊（396 寬），風景只畫左邊。
  const flat = height < 520 && width > height;
  const wide = width >= 600;
  const low = flat ? 0 : wide ? 210 : Math.min(236, height * 0.36);
  const box = { left: 0, right: flat ? 380 : 0, top: 0, bottom: low };
  return (
    <GateView
      {...p}
      tint={x.ink}
      shade={x.shade}
      back={
        <View aria-hidden style={[FILL, { overflow: "hidden", pointerEvents: "none", backgroundColor: x.ground }]}>
          <View style={[{ position: "absolute", ...box }, photo(x, width - (flat ? 380 : 0) > (height - low) * 1.02 ? "gate-wide" : "gate"), { transition: "transform 2.2s ease-in", transform: going ? "scale(1.16)" : "scale(1)", transformOrigin: "50% 70%" } as object]} />
          <View style={[{ position: "absolute", ...box }]}>
            <Drift x={x} n={wide ? 20 : 13} opacity={0.95} />
          </View>
        </View>
      }
    />
  );
}
