/** 雪夜：深藍的天空、月亮、星星、遠遠的雪丘，飄著小雪，上緣掛一串燈。當小樹卡、通行證抬頭的背景。 */
import { View } from "react-native";
import { XMAS_HILLS, XMAS_MOON, XMAS_NIGHT, XMAS_STARS } from "../../../../shared/src/skins/xmas-sky.ts";
import { Pic } from "../pic";
import { Flakes } from "./flakes.tsx";
import { act, FILL, LIGHTS_H, lightStrip } from "./marks.ts";
import { SLEIGH } from "../../../../shared/src/skins/xmas-pics.ts";

export function Sky({ lights, santa, hills, moon }: { lights?: boolean; santa?: boolean; hills?: boolean; moon?: boolean }) {
  return (
    <View aria-hidden style={[FILL, { overflow: "hidden", pointerEvents: "none" }, { backgroundImage: XMAS_NIGHT } as object]}>
      <Pic svg={XMAS_STARS} w="100%" h={90} style={{ position: "absolute", top: 0, left: 0 }} />
      {moon ? <Pic svg={XMAS_MOON} w={56} h={56} style={{ position: "absolute", top: 6, right: 10 }} /> : null}
      {hills ? <Pic svg={XMAS_HILLS} w="100%" h={40} style={{ position: "absolute", bottom: 0, left: 0 }} /> : null}
      {santa ? (
        <View {...act("sleigh")} style={{ position: "absolute", top: 18, left: 0, width: "100%", opacity: 0.9 }}>
          <Pic svg={SLEIGH} w={92} h={27} />
        </View>
      ) : null}
      <Flakes n={12} near color="#FFFFFF" />
      {lights ? <View {...act("blink")} style={[{ position: "absolute", top: 0, left: 0, right: 0, height: LIGHTS_H }, lightStrip()]} /> : null}
    </View>
  );
}
