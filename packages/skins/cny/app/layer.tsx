/**
 * 整個畫面淡淡的小動畫：梅花瓣一邊轉一邊飄下來，偶爾夾著一個小紅包、一片金箔；遠遠的幾盞天燈慢慢往上飄（杜杜龍 2027-01-02：每一款都要有，要浪漫）。
 * 只在逛的那幾頁放（首頁、找課、我的）；條碼那一頁不放；有影片或聲音在播就停，短影音、看課、聊天室、管理中心完全沒有。
 */
import { useEffect } from "react";
import { View } from "react-native";
import { useVoice } from "../../../kit/src/feel/voice.ts";
import { Pic } from "../../../kit/src/skin/pic";
import { useLayout } from "../../../kit/src/theme/layout.ts";
import { useReducedMotion } from "../../../kit/src/theme/reduced.ts";
import { useTheme } from "../../../kit/src/theme/theme.tsx";
import { z } from "../../../kit/src/theme/tokens.ts";
import { weak } from "../../../kit/src/theme/weak";
import { GOLD_BIT, PETAL, PLUM, RED_PACKET, SKY_LAMP } from "../bits.ts";
import { luck } from "../luck.ts";
import { act, FILL, paper } from "./marks.ts";
import { sparkle } from "./sparkle";

const OPEN = /^\/(?:home|find|me)\/?$/;
/** 這幾種頁連按鈕的花瓣都不放。 */
const PLAIN = /^\/(?:$|reel(?:\/|$)|admin(?:\/|$)|studio(?:\/|$)|chat\/[^/])/;
const LAMP = paper(SKY_LAMP);
/** 天燈：左（百分比）、多寬、幾秒飄一趟、從第幾秒開始。 */
const LAMPS = [[12, 30, 34, 6], [78, 24, 42, 25], [52, 18, 50, 38], [91, 32, 38, 15], [32, 22, 46, 4]] as const;
/** 飄下來的那一片是什麼：大部分是花瓣。 */
const what = (i: number): readonly [svg: string, w: number, h: number] => {
  const s = 9 + luck(i) * 6;
  if (i % 9 === 4) return [RED_PACKET, s * 1.1, s * 1.55];
  if (i % 6 === 2) return [PLUM, s * 1.5, s * 1.5];
  return i % 5 === 3 ? [GOLD_BIT, s * 0.75, s * 0.75] : [PETAL, s, s];
};
/** 飄下來的花瓣、紅包、金箔。大門自己放一份（那裡沒有 Air）。手機關掉動畫時是看不見的。 */
export function Petals({ n }: { n: number }) {
  return Array.from({ length: n }, (_, i) => {
        const [svg, w, h] = what(i);
        const secs = 13 + luck(i, 78.233) * 9;
        return (
          <View key={i} {...act(`cfall${i % 3}`)} style={[{ position: "absolute", top: 0, left: `${((i * 0.618) % 1) * 100}%` }, { color: ["#F08CA4", "#E2455A", "#F7A8B8"][i % 3], animationDuration: `${secs}s`, animationDelay: `${-luck(i, 39.425) * secs}s` } as object]}>
            <Pic svg={svg} w={w} h={h} />
          </View>
        );
      });
}
export function Air({ path }: { path: string }) {
  const { dark } = useTheme();
  const { width } = useLayout();
  const still = useReducedMotion();
  const busy = !!useVoice();
  const tap = !still && !busy && !PLAIN.test(path);
  useEffect(() => (tap ? sparkle() : undefined), [tap]);
  if (still || busy || !OPEN.test(path)) return null;
  const wide = width >= 700;
  const n = (wide ? 26 : 16) / (weak() ? 2 : 1);
  return (
    <View aria-hidden style={[FILL, { overflow: "hidden", pointerEvents: "none", zIndex: z.sticky, opacity: dark ? 0.62 : 0.5 }]}>
      {LAMPS.slice(0, weak() ? 1 : wide ? 5 : 3).map(([x, w, secs, from]) => (
        <View key={x} {...act("crise")} style={[{ position: "absolute", top: 0, left: `${x}%`, width: wide ? w * 1.5 : w, height: (wide ? w * 1.5 : w) * 1.32 }, LAMP, { animationDuration: `${secs}s`, animationDelay: `${-from}s` } as object]} />
      ))}
      <Petals n={n} />
    </View>
  );
}
