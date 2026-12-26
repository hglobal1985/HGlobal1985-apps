/** 飄雪。near＝在一張卡片裡下的小雪；不給就是整個畫面。數量少、每一片都很小，舊手機再少一半。 */
import { useMemo } from "react";
import { View } from "react-native";
import { weak } from "../../theme/weak";
import { Pic } from "../pic";
import { act, FILL } from "./marks.ts";
import { FLAKE } from "../../../../shared/src/skins/xmas-pics.ts";

/** 看起來隨意、但不會擠在一起：把寬度分成 n 格，每一格一片。 */
const spread = (n: number, near: boolean) =>
  Array.from({ length: n }, (_, i) => {
    const r = (k: number) => {
      const x = Math.sin((i + 1) * k) * 43758.5453;
      return x - Math.floor(x);
    };
    const big = r(12.9898);
    const secs = near ? 5 + r(78.233) * 5 : 10 + r(78.233) * 9 - big * 3;
    return { key: i, left: ((i * 0.618) % 1) * 100, size: near ? 4 + big * 5 : 7 + big * 11, way: i % 3, secs, late: -r(39.425) * secs, clear: 0.5 + big * 0.45, dot: near || i % 3 === 0 };
  });
export function Flakes({ n, near = false, color }: { n: number; near?: boolean; color: string }) {
  const list = useMemo(() => spread(weak() ? Math.ceil(n / 2) : n, near), [n, near]);
  return (
    <View aria-hidden style={[FILL, { overflow: "hidden", pointerEvents: "none" }]}>
      {list.map((f) => (
        <View key={f.key} {...act(near ? "near" : `fall${f.way}`)} style={[{ position: "absolute", top: 0, left: `${f.left}%`, opacity: f.clear }, { animationDuration: `${f.secs}s`, animationDelay: `${f.late}s` } as object]}>
          {f.dot ? <View style={{ width: f.size * 0.7, height: f.size * 0.7, borderRadius: 99, backgroundColor: color }} /> : <Pic svg={FLAKE} w={f.size} h={f.size} style={{ color }} />}
        </View>
      ))}
    </View>
  );
}
