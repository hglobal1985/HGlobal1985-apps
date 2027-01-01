/** 煙火放完慢慢飄下來的火花：很小、很淡，邊飄邊一閃一閃。數量少，舊手機再少一半。 */
import { View } from "react-native";
import { weak } from "../../../kit/src/theme/weak";
import { act, FILL } from "./marks.ts";

const NIGHT = ["#FFD66B", "#FFF1C9", "#FF8AB0", "#8FE8FF"] as const;
const DAY = ["#E0A21B", "#F0A93A", "#E2548A", "#2FA9CC"] as const;
/** 看起來隨意、但每次都一樣。 */
const luck = (i: number, k: number): number => {
  const x = Math.sin((i + 1) * k) * 43758.5453;
  return x - Math.floor(x);
};
export function Embers({ n, day }: { n: number; day: boolean }) {
  const hues = day ? DAY : NIGHT;
  return (
    <View aria-hidden style={[FILL, { overflow: "hidden", pointerEvents: "none" }]}>
      {Array.from({ length: weak() ? Math.ceil(n / 2) : n }, (_, i) => {
        const secs = 11 + luck(i, 78.233) * 8;
        const size = 3 + luck(i, 12.9898) * 4;
        return (
          <View key={i} {...act(`nfall${i % 2}`)} style={[{ position: "absolute", top: 0, left: `${((i * 0.618) % 1) * 100}%` }, { animationDuration: `${secs}s`, animationDelay: `${-luck(i, 39.425) * secs}s` } as object]}>
            <View style={{ width: size, height: size, borderRadius: 99, backgroundColor: hues[i % hues.length]! }} />
          </View>
        );
      })}
    </View>
  );
}
