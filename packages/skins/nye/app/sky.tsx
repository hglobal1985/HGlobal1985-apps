/** 跨年夜的天空：深藍到紫紅、星星、煙火、最下面一排大樓的影子。當小樹卡、通行證抬頭的背景。 */
import { View } from "react-native";
import { Pic } from "../../../kit/src/skin/pic";
import { LOW_CITY, NIGHT, STARS } from "../pics.ts";
import { CARD_SHOTS, Fireworks } from "./fireworks.tsx";
import { FILL } from "./marks.ts";

export function Sky({ city = 46 }: { /** 大樓的影子多高；0 就不畫。 */ city?: number }) {
  return (
    <View aria-hidden style={[FILL, { overflow: "hidden", pointerEvents: "none" }, { backgroundImage: NIGHT } as object]}>
      <Pic svg={STARS} w="100%" h={90} style={{ position: "absolute", top: 0, left: 0 }} />
      <View style={[FILL, { opacity: 0.7 }]}>
        <Fireworks list={CARD_SHOTS} />
      </View>
      {city ? <Pic svg={LOW_CITY} w="100%" h={city} style={{ position: "absolute", bottom: 0, left: 0, opacity: 0.75 }} /> : null}
    </View>
  );
}
