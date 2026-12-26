/** 雪夜：深藍的天空、月亮、星星、遠遠的雪丘，飄著小雪，上緣掛一串燈。當小樹卡、通行證抬頭的背景。 */
import { View } from "react-native";
import { wrap } from "../../../../shared/src/skins/wrap.ts";
import { Pic } from "../pic";
import { Flakes } from "./flakes.tsx";
import { act, FILL, LIGHTS_H, lightStrip } from "./marks.ts";
import { SLEIGH } from "../../../../shared/src/skins/xmas-pics.ts";

const star = (x: number, y: number, r: number, tw: number): string => `<circle class="tw${tw}" cx="${x}" cy="${y}" r="${r}" fill="#FFF6D6"/>`;
const STARS = wrap(400, 90, [[24, 34, 1.4, 1], [96, 22, 1.1, 2], [150, 44, 1.5, 3], [204, 26, 1.2, 1], [262, 40, 1.4, 2], [318, 24, 1.1, 3], [380, 46, 1.3, 1]].map((s) => star(s[0]!, s[1]!, s[2]!, s[3]!)).join("")).replace("<svg ", '<svg preserveAspectRatio="xMidYMin slice" ');
const MOON = wrap(60, 60, '<circle cx="30" cy="30" r="29" fill="#FFE9A8" opacity=".16"/><circle cx="30" cy="30" r="20" fill="#FFE9A8" opacity=".25"/><path d="M36 14a17 17 0 1 0 10 25A15 15 0 0 1 36 14z" fill="#FFEDB5"/>');
const HILLS = wrap(400, 44, '<path d="M0 22Q70 0 150 18T300 14T400 20V44H0z" fill="#33607F"/><path d="M0 34Q90 18 190 32T400 28V44H0z" fill="#4C7C9B"/>').replace("<svg ", '<svg preserveAspectRatio="none" ');

export function Sky({ lights, santa, hills }: { lights?: boolean; santa?: boolean; hills?: boolean }) {
  return (
    <View aria-hidden style={[FILL, { overflow: "hidden", pointerEvents: "none" }, { backgroundImage: "linear-gradient(#10273F, #1B4059 62%, #28587A)" } as object]}>
      <Pic svg={STARS} w="100%" h={90} style={{ position: "absolute", top: 0, left: 0 }} />
      <Pic svg={MOON} w={56} h={56} style={{ position: "absolute", top: 6, right: 10 }} />
      {hills ? <Pic svg={HILLS} w="100%" h={40} style={{ position: "absolute", bottom: 0, left: 0 }} /> : null}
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
