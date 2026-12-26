/** 雪夜耶誕的小裝飾：提示畫面的帽子、文字封面的雪、成就和排行榜的天空、聊天室的雪夜。放在哪裡看 theme/theme.tsx 的 Trims。 */
import { View } from "react-native";
import { HAT, SLEIGH } from "../../../../shared/src/skins/xmas-pics.ts";
import { chatSky, chatWoods, coverArt, crownSky } from "../../../../shared/src/skins/xmas-trims.ts";
import { type Trims, useTheme } from "../../theme/theme.tsx";
import { chatDark, chatLight } from "../../theme/tokens.ts";
import { Pic } from "../pic";
import { Flakes } from "./flakes.tsx";
import { act, FILL, LIGHTS_H, lightStrip } from "./marks.ts";

/** 每一格自己畫的底色都一樣，先算好。 */
const COVER = [coverArt(false), coverArt(true)] as const;
const still = { pointerEvents: "none", overflow: "hidden" } as const;

function Spot({ size }: { size: number }) {
  const w = size * 0.66;
  return <Pic svg={HAT} w={w} h={w * 0.8} x="hat" style={{ position: "absolute", left: -size * 0.1, top: -size * 0.27 }} />;
}
function Cover() {
  return <View aria-hidden style={[FILL, still, COVER[useTheme().dark ? 1 : 0]] as object} />;
}
function Crown() {
  const { dark } = useTheme();
  return (
    <View aria-hidden style={[{ position: "absolute", top: 0, left: 0, right: 0, height: 230 }, still, { backgroundImage: crownSky(dark) } as object]}>
      <View {...act("sleigh")} style={{ position: "absolute", top: 12, left: 0, width: "100%", opacity: 0.85 }}>
        <Pic svg={SLEIGH} w={92} h={27} />
      </View>
      <Flakes n={12} near color={dark ? "#DCEAF5" : "#FFFFFF"} />
      <View {...act("blink")} style={[{ height: LIGHTS_H }, lightStrip()]} />
    </View>
  );
}
function ChatBack() {
  const { dark } = useTheme();
  return (
    <View aria-hidden style={[FILL, still, { backgroundImage: chatSky(dark) } as object]}>
      <Pic svg={chatWoods(dark)} w="100%" h={130} style={{ position: "absolute", left: 0, bottom: 0 }} />
      <Flakes n={10} color={dark ? "#54708A" : "#FFFFFF"} />
    </View>
  );
}
export const TRIMS: Trims = {
  spot: Spot,
  cover: Cover,
  crown: Crown,
  chat: {
    back: ChatBack,
    light: { ...chatLight, back: "#BFD8EA", mine: "#A9E59A", side: "#33475E", pill: "rgba(16,39,63,0.32)", field: "#EDF3F8" },
    dark: { ...chatDark, back: "#101F2D", theirs: "#22313F", side: "#A9BCCD", bar: "#17212B", field: "#212D39", hint: "#A9BCCD" },
  },
};
