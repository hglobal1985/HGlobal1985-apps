/** 年夜的天空：深莓紫到朱紅、兩邊掛燈籠、最下面一排屋頂的影子。當小樹卡、通行證抬頭的背景。 */
import { View } from "react-native";
import { LAMP, LOW_ROOFS, NIGHT } from "../pics.ts";
import { act, FILL, paper } from "./marks.ts";

const ROOFS = paper(LOW_ROOFS);
const LAMPS = [LAMP(0), LAMP(2)].map(paper);
export function Sky({ roof = 46, lamps = true }: { /** 屋頂的影子多高。 */ roof?: number; lamps?: boolean }) {
  return (
    <View aria-hidden style={[FILL, { overflow: "hidden", pointerEvents: "none" }, { backgroundImage: NIGHT } as object]}>
      <View style={[{ position: "absolute", bottom: 0, left: "50%", width: roof * 20, minWidth: "100%", height: roof, opacity: 0.8 }, { transform: "translateX(-50%)" } as object, ROOFS]} />
      {(lamps ? LAMPS : []).map((pic, i) => (
        <View key={i} {...act("csway")} style={[{ position: "absolute", top: -6 - i * 5, [i ? "right" : "left"]: 8, width: 26, height: 39 }, pic, { animationDelay: `${-i * 1.9}s` } as object]} />
      ))}
    </View>
  );
}
