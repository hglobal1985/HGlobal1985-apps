/**
 * 一朵一朵的煙火：先有一道光往上衝，炸開、往下掉、淡掉。只用位移、放大、透明度；同時在天上的最多兩三朵，舊手機再少一半。
 * list＝每一朵的位置（左、上，百分比）、多大、哪一個顏色、幾秒一輪、晚幾秒。
 */
import { View } from "react-native";
import { weak } from "../../../kit/src/theme/weak";
import { Pic } from "../../../kit/src/skin/pic";
import { BOOMS, DAY_BOOMS, ROCKET } from "../pics.ts";
import { act, FILL } from "./marks.ts";

export type Shot = readonly [left: number, top: number, size: number, hue: number, secs: number, late: number];
/** 首頁最上面那張、大門、整個畫面、小卡片。 */
export const COVER_SHOTS: readonly Shot[] = [[20, 24, 84, 1, 6.2, 0], [76, 20, 92, 0, 7.1, -2.4], [46, 14, 70, 2, 7.9, -5.1], [90, 34, 66, 3, 8.6, -6.9], [33, 30, 60, 4, 9.4, -4]];
export const GATE_SHOTS: readonly Shot[] = [[22, 33, 150, 1, 6.4, -0.6], [79, 31, 168, 0, 7.3, -3], [50, 40, 120, 2, 8.1, -5.4], [87, 52, 110, 3, 8.9, -7.4], [13, 55, 104, 4, 9.6, -2.2]];
export const PAGE_SHOTS: readonly Shot[] = [[20, 24, 168, 0, 9, -1], [80, 44, 190, 1, 10.4, -6.2], [52, 68, 150, 2, 11.8, -3.4], [88, 15, 120, 3, 9.8, -8], [12, 52, 132, 4, 12.6, -9.6], [60, 30, 110, 1, 13.4, -5], [30, 82, 124, 3, 11.2, -7.6], [84, 78, 140, 0, 12.2, -10.8]];
/** 平板、電腦的畫面大，多放幾朵、大一點。 */
export const WIDE_SHOTS: readonly Shot[] = [...PAGE_SHOTS.map(([x, y, s, ...r]) => [x, y, Math.round(s * 1.35), ...r] as const), [40, 46, 190, 2, 10.8, -4.4], [68, 12, 170, 4, 12.9, -2], [6, 84, 180, 1, 13.7, -11.5]];
export const CARD_SHOTS: readonly Shot[] = [[11, 30, 60, 1, 6.6, -0.8], [92, 24, 50, 0, 7.8, -4], [52, 22, 40, 2, 8.8, -6.4]];
/** 成就、排行榜最上面（中間是獎章）。 */
export const CROWN_SHOTS: readonly Shot[] = [[16, 30, 76, 1, 6.6, -0.8], [84, 26, 92, 0, 7.8, -4], [72, 60, 52, 2, 8.8, -6.4]];

export function Fireworks({ list, day = false }: { list: readonly Shot[]; /** 放在淺色的頁面上：顏色深一點。 */ day?: boolean }) {
  const art = day ? DAY_BOOMS : BOOMS;
  const shots = weak() ? list.slice(0, Math.ceil(list.length / 2)) : list;
  return (
    <View aria-hidden style={[FILL, { overflow: "hidden", pointerEvents: "none" }]}>
      {shots.map(([x, y, size, hue, secs, late]) => {
        const beat = { animationDuration: `${secs}s`, animationDelay: `${late}s` } as object;
        return (
          <View key={`${x}-${y}`} style={{ position: "absolute", left: `${x}%`, top: `${y}%`, bottom: 0, width: 0 }}>
            <View {...act("nrise")} style={[{ position: "absolute", top: 0, bottom: 0, left: -2, width: 4 }, beat]}>
              <Pic svg={ROCKET} w={4} h={40} />
            </View>
            <View {...act("nboom")} style={[{ position: "absolute", left: -size / 2, top: -size / 2, width: size, height: size }, beat]}>
              <Pic svg={art[hue % art.length]!} w={size} h={size} />
            </View>
          </View>
        );
      })}
    </View>
  );
}
