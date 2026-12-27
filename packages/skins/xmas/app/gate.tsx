/** 大門的耶誕夜：拱門積雪、掛一圈燈，門上一個花圈，路燈戴雪帽，聖誕老人從牆前面飛過去。 */
import { View } from "react-native";
import { GateView } from "../../../kit/src/skin/classic/gate.tsx";
import { Pic } from "../../../kit/src/skin/pic";
import type { GateProps } from "../../../kit/src/skin/types.ts";
import { Circle, G, Path } from "../../../kit/src/ui/svg";
import { act } from "./marks.ts";
import { SLEIGH } from "../pics.ts";

const on = (deg: number, r: number): [number, number] => [195 + Math.sin((deg * Math.PI) / 180) * r, 308 - Math.cos((deg * Math.PI) / 180) * r];
const LAMPS = Array.from({ length: 13 }, (_, i) => ({ at: on(-84 + i * 14, 127 + (i % 2) * 5), fill: ["#F5C842", "#E5484F", "#7CC4F0", "#5DB383"][i % 4]!, tw: (i % 3) + 1 }));
const cable = LAMPS.map(({ at: [x, y] }, i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
/** 拱門上緣的積雪：外圈是圓弧，裡面一垂一垂。 */
const ridge = Array.from({ length: 23 }, (_, i) => i - 11);
const SNOW = `M${[...ridge.map((i) => on(i * 6, 158 - Math.abs(i) * 0.7)), ...ridge.map((i) => on(-i * 6, (i % 2 ? 138 : 147) + Math.abs(i) * 0.6))].map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}Z`;
const wreath = Array.from({ length: 24 }, (_, i) => ({ turn: i * 15, r: i % 2 ? 66 : 57, tilt: i % 2 ? 62 : 118, fill: ["#2F8A5B", "#1F6B45", "#3FA66B"][i % 3]! }));

function Deco({ open }: { open: boolean }) {
  return (
    <>
      <Path d={SNOW} fill="#EEF5FB" stroke="#EEF5FB" strokeWidth={7} strokeLinejoin="round" />
      <Path d={cable} fill="none" stroke="#1F4A35" strokeWidth={1.8} />
      {LAMPS.map(({ at: [x, y], fill, tw }) => (
        <G key={x}>
          <Circle cx={x} cy={y + 2} r={8.5} fill={fill} opacity={0.22} />
          <Circle cx={x} cy={y + 2} r={4.4} fill={fill} {...({ className: `tw${tw}` } as object)} />
        </G>
      ))}
      <G transform="translate(195 408)">
        <G {...({ style: { opacity: open ? 0 : 1, transition: "opacity .3s" } } as object)}>
          <Circle r={61} fill="none" stroke="#1F6B45" strokeWidth={15} />
          {wreath.map((x) => (
            <Path key={x.turn} d="M0-11C6-7 7 1 0 11-7 1-6-7 0-11z" fill={x.fill} transform={`rotate(${x.turn}) translate(0 ${-x.r}) rotate(${x.tilt})`} />
          ))}
          {[20, 75, 130, 230, 285, 340].map((a) => (
            <G key={a} transform={`rotate(${a}) translate(0 -61)`}>
              <Circle cx={-3.6} r={4} fill="#C8303B" />
              <Circle cx={3.6} cy={1} r={4} fill="#E5484F" />
              <Circle cy={-4.6} r={3.4} fill="#F5C842" />
            </G>
          ))}
          <G transform="translate(0 66)">
            <Path d="M-2 3L-15 27l7-3 3 6L3 6zM2 3l13 24-7-3-3 6L-3 6z" fill="#A31D28" />
            <Path d="M0 0C-10-18-28-16-27-2-26 12-9 10 0 0zM0 0C10-18 28-16 27-2 26 12 9 10 0 0z" fill="#D43B45" />
            <Circle r={6} fill="#E5484F" />
          </G>
        </G>
      </G>
      {[34, 356].map((x) => (
        <Path key={x} d={`M${x - 21} 317q2-13 13-13l2-10h12l2 10q11 0 13 13q-5 5-9 0-5 7-11 0-7 6-12 0-6 5-10 0z`} fill="#EEF5FB" />
      ))}
    </>
  );
}
export default function Gate(p: GateProps) {
  return (
    <GateView
      {...p}
      night
      over={<Deco open={!!p.going} />}
      back={
        <View {...act("sleigh")} aria-hidden style={[{ position: "absolute", top: "17%", left: 0, width: "100%", pointerEvents: "none" }, { animationDelay: "-1.5s" } as object]}>
          <Pic svg={SLEIGH} w={176} h={52} />
        </View>
      }
    />
  );
}
