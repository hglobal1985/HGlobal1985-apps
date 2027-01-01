/**
 * 大門：整片台北跨年夜——101 站在正中間，山坡上的人在看煙火，天上一朵接一朵。按了登入就從 3 開始倒數（登入照常在走，不會等它），101 滿天放煙火。
 * 字、登入按鈕的位置和經典校園一樣，只換後面的風景。
 */
import { useEffect, useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { GateView } from "../../../kit/src/skin/classic/gate.tsx";
import { Pic } from "../../../kit/src/skin/pic";
import type { GateProps } from "../../../kit/src/skin/types.ts";
import { Text } from "../../../kit/src/ui/text.tsx";
import { GATE_CITY, NIGHT, STARS } from "../pics.ts";
import { Fireworks, GATE_SHOTS } from "./fireworks.tsx";
import { FILL } from "./marks.ts";
import { shoot } from "./shoot";

function Count() {
  const { width, height } = useWindowDimensions();
  const [n, setN] = useState(3);
  useEffect(() => {
    if (n) {
      const t = setTimeout(() => setN(n - 1), 620);
      return () => clearTimeout(t);
    }
    shoot([[0.5, 0.2, 0.7], [0.2, 0.28, 0.44], [0.8, 0.26, 0.46], [0.34, 0.12, 0.36], [0.7, 0.1, 0.38]].map(([x, y, s], i) => ({ x: width * x!, y: height * y!, size: Math.min(width, 560) * s!, late: i * 170 })));
    return undefined;
  }, [n, width, height]);
  if (!n) return null;
  return (
    <View key={n} style={[{ position: "absolute", top: "9%", left: 0, right: 0, alignItems: "center" }, { animationName: "n-count", animationDuration: ".62s", animationFillMode: "both" } as object]}>
      <Text bold style={{ color: "#FFD66B", fontSize: 92, lineHeight: 110 }}>
        {n}
      </Text>
    </View>
  );
}
export default function Gate(p: GateProps) {
  const { width, height } = useWindowDimensions();
  // 下面白色面板大約 250 高；橫的時候面板在右邊（396 寬），城市畫到底、往左挪，101 才在字的下面。
  const flat = height < 520 && width > height;
  const side = flat ? 396 : 0;
  const wide = width >= 600;
  const low = flat ? 0 : wide ? height * 0.12 : Math.min(262, height * 0.4);
  return (
    <GateView
      {...p}
      night
      back={
        <View aria-hidden style={[FILL, { overflow: "hidden", pointerEvents: "none" }, { backgroundImage: NIGHT } as object]}>
          <Pic svg={STARS} w="100%" h={wide ? 220 : 110} style={{ position: "absolute", top: 0, left: 0 }} />
          <View style={[FILL, { bottom: low, right: side }]}>
            <Fireworks list={GATE_SHOTS} />
          </View>
          <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: low + 20, backgroundColor: "#0B0820" }} />
          <Pic svg={GATE_CITY} w="100%" h={Math.min(wide ? 620 : 430, height - low - (flat ? 88 : 150))} style={{ position: "absolute", left: flat ? -side / 2 : 0, bottom: low }} />
          {p.going ? <Count /> : null}
        </View>
      }
    />
  );
}
